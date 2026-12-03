FROM php:8.3-cli-bookworm

RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq-dev unzip \
    && docker-php-ext-install pcntl pdo_pgsql \
    && pecl install redis \
    && docker-php-ext-enable redis \
    && php -r 'exit(extension_loaded("posix") && extension_loaded("pcntl") && extension_loaded("redis") ? 0 : 1);' \
    && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /app

COPY composer.json composer.lock artisan ./
COPY app ./app
COPY app-modules ./app-modules
COPY bootstrap/app.php bootstrap/providers.php ./bootstrap/
COPY config ./config
COPY routes ./routes
COPY database/factories ./database/factories
COPY database/migrations ./database/migrations
COPY database/seeders ./database/seeders

RUN mkdir -p bootstrap/cache storage/framework/cache storage/framework/sessions storage/framework/views storage/logs \
    && composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader --no-scripts \
    && chown -R www-data:www-data bootstrap/cache storage

USER www-data
CMD ["php", "artisan", "horizon", "--no-interaction"]
