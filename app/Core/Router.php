<?php
// app/Core/Router.php

declare(strict_types=1);

namespace App\Core;

final class Router
{
    /** @var array<int, array{method: string, pattern: string, regex: string, handler: callable|array{0: class-string, 1: string}, options: array<string, bool>}> */
    private array $routes = [];

    /**
     * @param callable|array{0: class-string, 1: string} $handler
     * @param array<string, bool> $options
     */
    public function add(string $method, string $pattern, callable|array $handler, array $options = []): void
    {
        $normalized = '/' . trim($pattern, '/');
        if ($normalized === '//') {
            $normalized = '/';
        }

        $regex = preg_replace_callback('/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/', static function (array $matches): string {
            return '(?P<' . $matches[1] . '>[^/]+)';
        }, $normalized);

        $this->routes[] = [
            'method' => strtoupper($method),
            'pattern' => $normalized,
            'regex' => '#^' . $regex . '$#',
            'handler' => $handler,
            'options' => $options,
        ];
    }

    /**
     * @param callable|array{0: class-string, 1: string} $handler
     * @param array<string, bool> $options
     */
    public function get(string $pattern, callable|array $handler, array $options = []): void
    {
        $this->add('GET', $pattern, $handler, $options);
    }

    /**
     * @param callable|array{0: class-string, 1: string} $handler
     * @param array<string, bool> $options
     */
    public function post(string $pattern, callable|array $handler, array $options = []): void
    {
        $this->add('POST', $pattern, $handler, $options);
    }

    /**
     * @param callable|array{0: class-string, 1: string} $handler
     * @param array<string, bool> $options
     */
    public function put(string $pattern, callable|array $handler, array $options = []): void
    {
        $this->add('PUT', $pattern, $handler, $options);
    }

    /**
     * @param callable|array{0: class-string, 1: string} $handler
     * @param array<string, bool> $options
     */
    public function delete(string $pattern, callable|array $handler, array $options = []): void
    {
        $this->add('DELETE', $pattern, $handler, $options);
    }

    public function dispatch(?string $method = null, ?string $uri = null): void
    {
        $httpMethod = strtoupper($method ?? (string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));
        if ($httpMethod === 'POST') {
            $override = strtoupper(trim((string) ($_SERVER['HTTP_X_HTTP_METHOD_OVERRIDE'] ?? '')));
            if (in_array($override, ['PUT', 'DELETE', 'PATCH'], true)) {
                $httpMethod = $override;
            }
        }

        $requestUri = $uri ?? (string) ($_SERVER['REQUEST_URI'] ?? '/');
        $path = (string) (parse_url($requestUri, PHP_URL_PATH) ?? '/');

        $basePath = Config::basePath();
        if ($basePath !== '' && str_starts_with($path, $basePath)) {
            $path = substr($path, strlen($basePath));
        }

        $path = '/' . trim($path, '/');
        if ($path === '//') {
            $path = '/';
        }

        $isApi = str_starts_with($path, '/api/');

        foreach ($this->routes as $route) {
            if ($route['method'] !== $httpMethod) {
                continue;
            }

            if (!preg_match($route['regex'], $path, $matches)) {
                continue;
            }

            $params = [];
            foreach ($matches as $key => $value) {
                if (is_string($key)) {
                    $params[$key] = rawurldecode($value);
                }
            }

            $this->enforceOptions($route['options'], $isApi);

            $handler = $route['handler'];
            if (is_array($handler)) {
                [$class, $action] = $handler;
                $controller = new $class();
                $controller->{$action}($params);
                return;
            }

            $handler($params);
            return;
        }

        if ($isApi) {
            Response::error('Endpoint not found.', 404);
        }

        http_response_code(404);
        echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>404 - Not Found</title></head>';
        echo '<body style="background:#0f1117;color:#e6edf3;font-family:system-ui,sans-serif;padding:3rem;text-align:center;">';
        echo '<h1>404</h1><p>Page not found.</p><a href="' . Security::e(Config::url('/')) . '" style="color:#58a6ff;">Back to Desk</a>';
        echo '</body></html>';
    }

    /** @param array<string, bool> $options */
    private function enforceOptions(array $options, bool $isApi): void
    {
        if (!empty($options['auth']) && !Security::isLoggedIn()) {
            if ($isApi) {
                Response::error('Authentication required.', 401);
            }
            Response::redirect('/login');
        }

        if (!empty($options['admin']) && !Security::isAdmin()) {
            if ($isApi) {
                Response::error('Administrator access required.', 403);
            }
            http_response_code(403);
            echo 'Forbidden: administrator access required.';
            exit;
        }

        if (!empty($options['csrf']) && !Security::verifyCsrf()) {
            if ($isApi) {
                Response::error('Invalid or missing CSRF token.', 419);
            }
            http_response_code(419);
            echo 'Invalid CSRF token. Please refresh the page and try again.';
            exit;
        }
    }
}