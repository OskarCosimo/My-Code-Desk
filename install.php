<?php
// install.php

declare(strict_types=1);

require_once __DIR__ . '/app/Core/Config.php';
require_once __DIR__ . '/app/Core/Database.php';
require_once __DIR__ . '/app/Core/Security.php';

use App\Core\Config;
use App\Core\Database;
use App\Core\Security;

$alreadyInstalled = Config::isInstalled();
$errors = [];
$success = false;

$hasMysql = extension_loaded('pdo_mysql');
$hasSqlite = extension_loaded('pdo_sqlite');

$requirements = [
    ['label' => 'PHP >= 8.1', 'ok' => version_compare(PHP_VERSION, '8.1.0', '>='), 'detail' => PHP_VERSION],
    ['label' => 'PDO MySQL Extension', 'ok' => $hasMysql, 'detail' => $hasMysql ? 'OK' : 'Missing', 'optional' => true],
    ['label' => 'PDO SQLite Extension', 'ok' => $hasSqlite, 'detail' => $hasSqlite ? 'OK' : 'Missing', 'optional' => true],
    ['label' => 'cURL Extension', 'ok' => extension_loaded('curl'), 'detail' => extension_loaded('curl') ? 'OK' : 'Missing'],
    ['label' => 'OpenSSL Extension', 'ok' => extension_loaded('openssl'), 'detail' => extension_loaded('openssl') ? 'OK' : 'Missing'],
    ['label' => 'mbstring Extension', 'ok' => extension_loaded('mbstring'), 'detail' => extension_loaded('mbstring') ? 'OK' : 'Missing'],
    ['label' => 'ZipArchive (GitHub Updater)', 'ok' => class_exists(\ZipArchive::class), 'detail' => class_exists(\ZipArchive::class) ? 'OK' : 'Optional / Missing', 'optional' => true],
];

$configDir = Config::rootPath('config');
$uploadsDir = Config::uploadsPath();
$storageDir = Config::rootPath('storage');
foreach ([$configDir, $uploadsDir, $storageDir] as $dir) {
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
}

$requirements[] = ['label' => 'config/ writable', 'ok' => is_dir($configDir) && is_writable($configDir), 'detail' => is_writable($configDir) ? 'Writable' : 'Not writable'];
$requirements[] = ['label' => 'storage/ writable', 'ok' => is_dir($storageDir) && is_writable($storageDir), 'detail' => is_writable($storageDir) ? 'Writable' : 'Not writable'];
$requirements[] = ['label' => 'uploads/ writable', 'ok' => is_dir($uploadsDir) && is_writable($uploadsDir), 'detail' => is_writable($uploadsDir) ? 'Writable' : 'Not writable'];

$canInstall = ($hasMysql || $hasSqlite);
foreach ($requirements as $req) {
    if (empty($req['optional']) && empty($req['ok'])) {
        $canInstall = false;
    }
}

$defaultDriver = $hasMysql ? 'mysql' : 'sqlite';
$form = [
    'db_driver' => $defaultDriver,
    'sqlite_path' => 'storage/database.sqlite',
    'db_host' => '127.0.0.1',
    'db_port' => '3306',
    'db_name' => 'my_code_desk',
    'db_user' => 'root',
    'db_pass' => '',
    'admin_user' => 'admin',
    'admin_email' => '',
    'github_repo' => 'OskarCosimo/My-Code-Desk',
];

if (!$alreadyInstalled && $_SERVER['REQUEST_METHOD'] === 'POST' && $canInstall) {
    foreach (array_keys($form) as $key) {
        if (isset($_POST[$key])) {
            $form[$key] = trim((string) $_POST[$key]);
        }
    }

    $driver = $form['db_driver'] === 'sqlite' ? 'sqlite' : 'mysql';
    $form['db_driver'] = $driver;

    $adminPass = (string) ($_POST['admin_pass'] ?? '');
    $adminPassConfirm = (string) ($_POST['admin_pass_confirm'] ?? '');

    if ($driver === 'sqlite') {
        if (!$hasSqlite) {
            $errors[] = 'PDO SQLite extension is not enabled on this server.';
        }
        if ($form['sqlite_path'] === '') {
            $errors[] = 'SQLite database file path is required.';
        }
    } else {
        if (!$hasMysql) {
            $errors[] = 'PDO MySQL extension is not enabled on this server.';
        }
        if ($form['db_host'] === '' || $form['db_name'] === '' || $form['db_user'] === '') {
            $errors[] = 'Database host, name, and username are required.';
        }
    }

    if ($form['admin_user'] === '' || strlen($form['admin_user']) < 3) {
        $errors[] = 'Admin username must be at least 3 characters.';
    }
    if (strlen($adminPass) < 8) {
        $errors[] = 'Admin password must be at least 8 characters.';
    }
    if ($adminPass !== $adminPassConfirm) {
        $errors[] = 'Admin passwords do not match.';
    }

    if ($errors === []) {
        try {
            if ($driver === 'sqlite') {
                $resolvedSqlite = Database::resolveSqlitePath($form['sqlite_path']);
                $pdo = Database::connectSqlite($resolvedSqlite);
                $schemaPath = Config::rootPath('database/schema.sqlite.sql');
            } else {
                $pdo = Database::connectWith(
                    $form['db_host'],
                    max(1, (int) $form['db_port']),
                    $form['db_name'],
                    $form['db_user'],
                    (string) ($_POST['db_pass'] ?? '')
                );
                $schemaPath = Config::rootPath('database/schema.sql');
            }

            if (!is_file($schemaPath)) {
                throw new RuntimeException('Schema file is missing: ' . basename($schemaPath));
            }
            $schemaSql = file_get_contents($schemaPath);
            if ($schemaSql === false || trim($schemaSql) === '') {
                throw new RuntimeException('Schema file is empty: ' . basename($schemaPath));
            }
            $pdo->exec($schemaSql);

            // Create or keep existing admin user cleanly.
            $existingUser = $pdo->prepare('SELECT id FROM users WHERE username = :username LIMIT 1');
            $existingUser->execute(['username' => $form['admin_user']]);
            if ($existingUser->fetchColumn() === false) {
                $insUser = $pdo->prepare(
                    'INSERT INTO users (username, email, password_hash, role, is_active)
                     VALUES (:username, :email, :hash, :role, 1)'
                );
                $insUser->execute([
                    'username' => $form['admin_user'],
                    'email' => $form['admin_email'] !== '' ? $form['admin_email'] : null,
                    'hash' => Security::hashPassword($adminPass),
                    'role' => 'admin',
                ]);
            }

            // Persist initial updater and version settings.
            $upsertSql = $driver === 'sqlite'
                ? 'INSERT INTO settings (setting_key, setting_value)
                   VALUES (:k, :v)
                   ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value'
                : 'INSERT INTO settings (setting_key, setting_value)
                   VALUES (:k, :v)
                   ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)';

            $repoSetting = $form['github_repo'] !== '' ? $form['github_repo'] : 'OskarCosimo/My-Code-Desk';
            $setStmt = $pdo->prepare($upsertSql);
            $initialSettings = [
                'github_repo' => $repoSetting,
                'app_version' => Config::APP_VERSION,
            ];
            foreach ($initialSettings as $k => $v) {
                $setStmt->execute(['k' => $k, 'v' => $v]);
            }

            // Generate config/config.php with a strong random secret and no hardcoded host.
            $secret = bin2hex(random_bytes(32));
            $dbConfig = $driver === 'sqlite'
                ? [
                    'driver' => 'sqlite',
                    'path' => $form['sqlite_path'],
                ]
                : [
                    'driver' => 'mysql',
                    'host' => $form['db_host'],
                    'port' => max(1, (int) $form['db_port']),
                    'name' => $form['db_name'],
                    'user' => $form['db_user'],
                    'pass' => (string) ($_POST['db_pass'] ?? ''),
                    'charset' => 'utf8mb4',
                ];

            $configArray = [
                'app' => [
                    'secret' => $secret,
                    'base_path' => '',
                ],
                'db' => $dbConfig,
            ];

            $configPhp = "<?php\n// config/config.php\n\nreturn " . var_export($configArray, true) . ";\n";
            if (file_put_contents(Config::configFilePath(), $configPhp, LOCK_EX) === false) {
                throw new RuntimeException('Failed to write config/config.php.');
            }

            // Harden uploads/ and storage/ against direct access and script execution.
            $uploadsHtaccess = $uploadsDir . DIRECTORY_SEPARATOR . '.htaccess';
            if (!is_file($uploadsHtaccess)) {
                @file_put_contents(
                    $uploadsHtaccess,
                    "Options -Indexes -ExecCGI\n<FilesMatch \"\\.(php|phtml|php5|php7|php8|phar)$\">\n    Require all denied\n</FilesMatch>\n"
                );
            }
            $storageHtaccess = $storageDir . DIRECTORY_SEPARATOR . '.htaccess';
            if (!is_file($storageHtaccess)) {
                @file_put_contents($storageHtaccess, "Options -Indexes\nRequire all denied\n");
            }

            // Lock the installer.
            file_put_contents(Config::rootPath('config/.installed'), date('c'), LOCK_EX);
            $success = true;
            $alreadyInstalled = true;
        } catch (\Throwable $e) {
            $errors[] = $e->getMessage();
        }
    }
}

$cssUrl = Config::url('/public/assets/css/app.css');
$loginUrl = Config::url('/login');
?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Install - My Code Desk</title>
    <link rel="stylesheet" href="<?= Security::e($cssUrl) ?>">
</head>
<body>
<div class="auth-shell">
    <div class="auth-card wide">
        <div class="auth-brand">
            <div class="brand-mark">MCD</div>
            <div>
                <h1>My Code Desk Installer</h1>
                <p>Initial setup wizard (v<?= Security::e(Config::APP_VERSION) ?>)</p>
            </div>
        </div>

        <?php if ($success): ?>
            <div class="alert alert-ok">
                Installation completed successfully! For extra security, you can delete <code>install.php</code> or keep it locked via <code>config/.installed</code>.
            </div>
            <a href="<?= Security::e($loginUrl) ?>" class="btn btn-primary btn-block">Go to Login →</a>
        <?php elseif ($alreadyInstalled): ?>
            <div class="alert alert-warn">
                My Code Desk is already installed (<code>config/.installed</code> exists). Remove that file only if you intend to re-run setup.
            </div>
            <a href="<?= Security::e($loginUrl) ?>" class="btn btn-primary btn-block">Open Login →</a>
        <?php else: ?>
            <div class="env-grid">
                <?php foreach ($requirements as $req): ?>
                    <div class="env-item">
                        <span><?= Security::e($req['label']) ?></span>
                        <strong style="color: <?= $req['ok'] ? '#8ee09c' : (!empty($req['optional']) ? '#f0cf7b' : '#ff9c97') ?>;">
                            <?= Security::e($req['detail']) ?>
                        </strong>
                    </div>
                <?php endforeach; ?>
            </div>

            <?php if (!$hasMysql && !$hasSqlite): ?>
                <div class="alert alert-error">Neither <code>pdo_mysql</code> nor <code>pdo_sqlite</code> is enabled in PHP.</div>
            <?php endif; ?>

            <?php if ($errors !== []): ?>
                <div class="alert alert-error">
                    <?php foreach ($errors as $err): ?>
                        <div><?= Security::e($err) ?></div>
                    <?php endforeach; ?>
                </div>
            <?php endif; ?>

            <form method="post" class="form-stack" id="installForm">
                <h3>1. Database Engine</h3>
                <label class="field">
                    <span>Driver</span>
                    <select name="db_driver" id="dbDriverSelect">
                        <option value="sqlite" <?= $form['db_driver'] === 'sqlite' ? 'selected' : '' ?> <?= $hasSqlite ? '' : 'disabled' ?>>
                            SQLite (single file, quick setup)
                        </option>
                        <option value="mysql" <?= $form['db_driver'] === 'mysql' ? 'selected' : '' ?> <?= $hasMysql ? '' : 'disabled' ?>>
                            MySQL / MariaDB (multi-user / high load)
                        </option>
                    </select>
                </label>

                <div id="sqliteFields" class="form-stack <?= $form['db_driver'] === 'sqlite' ? '' : 'hidden' ?>">
                    <label class="field">
                        <span>SQLite File Path (relative to app root or absolute)</span>
                        <input type="text" name="sqlite_path" value="<?= Security::e($form['sqlite_path']) ?>">
                    </label>
                    <div class="info-banner">
                        Zero database server required. The file is stored inside <code>storage/</code>, which is blocked from direct web access.
                    </div>
                </div>

                <div id="mysqlFields" class="form-stack <?= $form['db_driver'] === 'mysql' ? '' : 'hidden' ?>">
                    <div class="grid-3">
                        <label class="field">
                            <span>Host</span>
                            <input type="text" name="db_host" value="<?= Security::e($form['db_host']) ?>">
                        </label>
                        <label class="field">
                            <span>Port</span>
                            <input type="number" name="db_port" value="<?= Security::e($form['db_port']) ?>">
                        </label>
                        <label class="field">
                            <span>Database Name</span>
                            <input type="text" name="db_name" value="<?= Security::e($form['db_name']) ?>">
                        </label>
                    </div>
                    <div class="grid-2">
                        <label class="field">
                            <span>DB Username</span>
                            <input type="text" name="db_user" value="<?= Security::e($form['db_user']) ?>">
                        </label>
                        <label class="field">
                            <span>DB Password</span>
                            <input type="password" name="db_pass" value="">
                        </label>
                    </div>
                </div>

                <h3>2. Administrator Account</h3>
                <div class="grid-2">
                    <label class="field">
                        <span>Admin Username</span>
                        <input type="text" name="admin_user" value="<?= Security::e($form['admin_user']) ?>" required>
                    </label>
                    <label class="field">
                        <span>Admin Email (optional)</span>
                        <input type="email" name="admin_email" value="<?= Security::e($form['admin_email']) ?>">
                    </label>
                </div>
                <div class="grid-2">
                    <label class="field">
                        <span>Password (min 8 chars)</span>
                        <input type="password" name="admin_pass" required>
                    </label>
                    <label class="field">
                        <span>Confirm Password</span>
                        <input type="password" name="admin_pass_confirm" required>
                    </label>
                </div>

                <h3>3. GitHub Auto-Update Source</h3>
                <label class="field">
                    <span>GitHub Repository</span>
                    <input type="text" name="github_repo" value="<?= Security::e($form['github_repo']) ?>" placeholder="OskarCosimo/My-Code-Desk">
                </label>

                <button type="submit" class="btn btn-primary btn-block" <?= $canInstall ? '' : 'disabled' ?>>
                    Install My Code Desk
                </button>
            </form>
        <?php endif; ?>
    </div>
</div>
<script>
    (function () {
        const select = document.getElementById('dbDriverSelect');
        const sqliteFields = document.getElementById('sqliteFields');
        const mysqlFields = document.getElementById('mysqlFields');
        if (!select || !sqliteFields || !mysqlFields) {
            return;
        }
        const sync = () => {
            const isSqlite = select.value === 'sqlite';
            sqliteFields.classList.toggle('hidden', !isSqlite);
            mysqlFields.classList.toggle('hidden', isSqlite);
            sqliteFields.querySelectorAll('input').forEach((el) => { el.required = isSqlite; });
            mysqlFields.querySelectorAll('input[name="db_host"], input[name="db_port"], input[name="db_name"], input[name="db_user"]').forEach((el) => {
                el.required = !isSqlite;
            });
        };
        select.addEventListener('change', sync);
        sync();
    })();
</script>
</body>
</html>
