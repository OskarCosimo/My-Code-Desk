<?php
// app/Views/layouts/main.php

use App\Core\Config;
use App\Core\Security;

/** @var string $content */
$pageTitle = $pageTitle ?? Config::APP_NAME;
$activePage = $activePage ?? '';
$csrfToken = Security::csrfToken();
$currentUser = $currentUser ?? Security::currentUser();

$assetVersion = static function (string $relPath): string {
    $full = Config::rootPath($relPath);
    return is_file($full) ? (string) filemtime($full) : Config::APP_VERSION;
};
?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= Security::e($pageTitle) ?></title>
    <link rel="stylesheet" href="<?= Security::e(Config::url('/public/assets/css/app.css')) ?>?v=<?= Security::e($assetVersion('public/assets/css/app.css')) ?>">
    <?php if ($activePage === 'chat'): ?>
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github-dark.min.css">
    <?php endif; ?>
    <script>
        window.MCD_CONFIG = <?= json_encode([
            'appName' => Config::APP_NAME,
            'basePath' => Config::basePath(),
            'baseUrl' => Config::baseUrl(),
            'csrfToken' => $csrfToken,
            'isAdmin' => Security::isAdmin(),
            'activePage' => $activePage,
        ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) ?>;
    </script>
</head>
<body class="page-<?= Security::e($activePage !== '' ? $activePage : 'auth') ?>">
    <?= $content ?>

    <?php if ($activePage === 'chat'): ?>
        <script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js" defer></script>
        <script src="https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.1.6/purify.min.js" defer></script>
        <script type="module" src="<?= Security::e(Config::url('/public/assets/js/chat.js')) ?>?v=<?= Security::e($assetVersion('public/assets/js/chat.js')) ?>"></script>
    <?php elseif ($activePage === 'admin'): ?>
        <script type="module" src="<?= Security::e(Config::url('/public/assets/js/admin.js')) ?>?v=<?= Security::e($assetVersion('public/assets/js/admin.js')) ?>"></script>
    <?php endif; ?>
</body>
</html>