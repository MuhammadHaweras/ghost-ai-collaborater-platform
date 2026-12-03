FROM node:24-bookworm-slim AS frontend

WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm install --no-audit --no-fund
COPY vite.config.js tsconfig.json ./
COPY app-modules ./app-modules
COPY resources ./resources
RUN npm run build

FROM dunglas/frankenphp:1-php8.3-bookworm

RUN install-php-extensions pcntl pdo_pgsql redis zip opcache \
    && cp "$PHP_INI_DIR/php.ini-production" "$PHP_INI_DIR/php.ini" \
    && setcap CAP_NET_BIND_SERVICE=+eip /usr/local/bin/frankenphp \
    && chown -R www-data:www-data /config/caddy /data/caddy

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /app

COPY artisan composer.json composer.lock ./
COPY app ./app
COPY app-modules ./app-modules
COPY bootstrap ./bootstrap
COPY config ./config
COPY database ./database
COPY routes ./routes
COPY resources/views ./resources/views
COPY public ./public
COPY --from=frontend /app/public/build ./public/build

RUN mkdir -p bootstrap/cache storage/app/private storage/framework/cache/data \
        storage/framework/sessions storage/framework/views storage/logs \
    && COMPOSER_ALLOW_SUPERUSER=1 composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader \
    && chown -R www-data:www-data bootstrap/cache storage

COPY Caddyfile Caddyfile.vercel /etc/caddy/

USER www-data
CMD ["sh", "-ec", "\
    if [ \"${GHOST_AI_VERCEL:-0}\" = 1 ]; then \
        exec frankenphp run --config /etc/caddy/Caddyfile.vercel --adapter caddyfile; \
    fi; \
    php artisan migrate --force --no-interaction; \
    exec frankenphp run --config /etc/caddy/Caddyfile"]
