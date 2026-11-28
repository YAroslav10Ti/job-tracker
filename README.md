# Job Tracker

Веб-приложение для учёта откликов на вакансии: на какую позицию откликнулись, на каком этапе отклик, какая статистика по статусам.

**Демо:** https://careerbase.ru

**Демо-доступ для проверки**

- Логин: demo@careerbase.ru
- Пароль: demopassword

Все данные в демо-аккаунте вымышленные. Регистрация новых пользователей на сайте отключена.

## Что умеет

- Регистрация и вход по JWT. Каждый пользователь видит только свои вакансии.
- Создание, редактирование и удаление вакансий со статусами: «Заинтересован», «Подана заявка», «Собеседование», «Отклонена».
- Поиск по названию должности.
- Статистика по статусам. Она считается в фоне и не задерживает список вакансий.
- История действий и инсайты по откликам.
- Смена пароля только для авторизованного пользователя.

## Архитектура

Браузер обращается к сайту по HTTPS. Caddy принимает запрос и передаёт его в FastAPI. FastAPI отдаёт и API, и статику интерфейса.

- PostgreSQL хранит пользователей и вакансии.
- Redis отвечает за кеш списков, блокировку пересчёта статистики (60 секунд), лимит попыток входа (5 в минуту) и хранение статистики.
- RabbitMQ и Celery выполняют пересчёт статистики в фоне. Запрос списка ставит задачу и не ждёт её результата.
- Kafka передаёт события создания, изменения и удаления вакансий. Два независимых консьюмера: history-consumer ведёт историю действий, insights-consumer считает инсайты.
- Prometheus и Grafana собирают метрики API и инфраструктуры. Дашборд хранится в репозитории в папке grafana/dashboards. Запускаются отдельным профилем.

Потоки данных:

Браузер → Caddy (HTTPS) → FastAPI → PostgreSQL и Redis
FastAPI → RabbitMQ → Celery worker → PostgreSQL → Redis (статистика)
FastAPI → Kafka → history-consumer и insights-consumer → Redis

## Стек

Python 3.12, FastAPI, SQLAlchemy 2 (async), Alembic, Pydantic, PostgreSQL 18, Redis 7, RabbitMQ 4, Celery 5, Kafka 4.1, Caddy 2, Docker Compose, Prometheus, Grafana, GitHub Actions, pytest.

## Структура проекта

- backend/app — API, сервисы, работа с БД, Redis, Kafka и Celery
- backend/migrations — миграции Alembic
- backend/tests — автотесты
- frontend — интерфейс (HTML, CSS, JavaScript без фреймворков)
- prometheus, grafana — конфиги мониторинга
- scripts — резервное копирование БД
- docker-compose.yml, Caddyfile — запуск и HTTPS

## Локальный запуск

1. Скопируйте шаблон настроек: cp .env.example .env
2. Заполните пароли и SECRET_KEY. Ключ генерируется командой: python3 -c "import secrets; print(secrets.token_hex(32))". Для доступа к Swagger поставьте ENABLE_DOCS=true.
3. Запустите: docker compose up -d --build
4. Сайт откроется на http://localhost:8000, Swagger на http://localhost:8000/docs (при ENABLE_DOCS=true).

Мониторинг запускается отдельно: docker compose --profile monitoring up -d. Grafana будет доступна на http://localhost:3000.

## Тесты

cd backend, затем pip install -r requirements-dev.txt и pytest -q.

Тесты не требуют PostgreSQL, Redis и Kafka: используется SQLite в памяти и fakeredis. В CI дополнительно проверяются миграции Alembic и их соответствие моделям.

## Деплой

Сервер: Ubuntu 24.04, Docker с Compose, публичный IP и домен с A-записью на этот IP.

1. Установить Docker, открыть порты 22, 80 и 443.
2. Клонировать репозиторий в /opt/job-tracker.
3. Создать .env из .env.example: домен, пароли, SECRET_KEY, ENABLE_DOCS=false, CELERY_ENABLED=true.
4. Запустить: docker compose --profile prod up -d --build
5. Caddy сам получит сертификат Let's Encrypt для домена.

Порты баз данных, Redis, RabbitMQ и Kafka привязаны к 127.0.0.1 и наружу не открыты.

Обновление: git pull, затем docker compose --profile prod up -d --build api и docker compose --profile prod restart caddy.

## Безопасность

- Пароли хранятся в виде bcrypt-хешей, токен JWT живёт ограниченное время.
- Лимит попыток входа: 5 в минуту на адрес почты.
- Caddy выставляет заголовки HSTS, Content-Security-Policy и запрет встраивания в iframe.
- Swagger и служебный адрес /metrics на публичном домене закрыты.
- Секреты хранятся только в .env на сервере и в репозиторий не попадают.
- Сайт не загружает внешние ресурсы и не отправляет запросы к сторонним сервисам.

## Персональные данные

Персональные данные хранятся на сервере в России. Пользователь может удалить свой аккаунт и все вакансии командой DELETE /api/jobs/me (с токеном авторизации). Публичная регистрация закрыта.

## Резервное копирование

Скрипт scripts/backup.sh создаёт дамп PostgreSQL в папке backups и удаляет дампы старше 14 дней. На сервере он запускается по cron раз в сутки.

## Что не сделано

- Нет высокой доступности: один сервер, по одной копии каждого сервиса.
- Нет автоматического деплоя: выкладка выполняется вручную.
- Нет интеграционных тестов с реальными PostgreSQL, Redis и Kafka в CI.

## Автор

Титов Ярослав, студент МГТУ им. Н.Э. Баумана.
GitHub: github.com/YAroslav10Ti