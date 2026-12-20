<?php
// app/Views/layouts/main.php

use App\Core\Config;
use App\Core\Security;

/** @var string $content */
$pageTitle = $pageTitle ?? Config::APP_NAME;
$activePage = $activePage ?? '';
$csrfToken = Security::csrfToken();
$currentUser = $currentUser ?? Security::currentUser();

$version = rawurlencode(Config::APP_VERSION);
$jsBase = Config::url('/public/assets/js/');
$vendorWysiwygBase = '/public/vendor/My-WYSIWYG-main/dist';
?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title><?= Security::e($pageTitle) ?></title>
    <link rel="stylesheet" href="<?= Security::e(Config::url('/public/assets/css/app.css')) ?>?v=<?= Security::e($version) ?>">
    <?php if ($activePage === 'chat'): ?>
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github-dark.min.css">
        <link rel="stylesheet" href="<?= Security::e(Config::url($vendorWysiwygBase . '/my_wysiwyg.min.css')) ?>?v=<?= Security::e($version) ?>">
        <link rel="stylesheet" href="<?= Security::e(Config::url($vendorWysiwygBase . '/plugins/code_workspace/code_workspace.min.css')) ?>?v=<?= Security::e($version) ?>">
    <?php endif; ?>

    <!-- Native Import Map: guarantees all imported ES submodules always use Config::APP_VERSION for cache busting -->
    <script type="importmap">
    {
        "imports": {
            "./api.js": "<?= Security::e(Config::url('/public/assets/js/api.js?v=' . $version)) ?>",
            "./markdown.js": "<?= Security::e(Config::url('/public/assets/js/markdown.js?v=' . $version)) ?>",
            "./vram.js": "<?= Security::e(Config::url('/public/assets/js/vram.js?v=' . $version)) ?>",
            "./code_workspace_manager.js": "<?= Security::e(Config::url('/public/assets/js/code_workspace_manager.js?v=' . $version)) ?>"
        },
        "scopes": {
            "<?= Security::e($jsBase) ?>": {
                "./api.js": "<?= Security::e(Config::url('/public/assets/js/api.js?v=' . $version)) ?>",
                "./markdown.js": "<?= Security::e(Config::url('/public/assets/js/markdown.js?v=' . $version)) ?>",
                "./vram.js": "<?= Security::e(Config::url('/public/assets/js/vram.js?v=' . $version)) ?>",
                "./code_workspace_manager.js": "<?= Security::e(Config::url('/public/assets/js/code_workspace_manager.js?v=' . $version)) ?>"
            }
        }
    }
    </script>

    <script>
        window.MCD_CONFIG = <?= json_encode([
            'appName' => Config::APP_NAME,
            'appVersion' => Config::APP_VERSION,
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
        <script src="<?= Security::e(Config::url($vendorWysiwygBase . '/my_wysiwyg_i18n.min.js')) ?>?v=<?= Security::e($version) ?>" defer></script>
        <script src="<?= Security::e(Config::url($vendorWysiwygBase . '/my_wysiwyg.min.js')) ?>?v=<?= Security::e($version) ?>" defer></script>
        <script src="<?= Security::e(Config::url($vendorWysiwygBase . '/plugins/code_workspace/code_workspace.min.js')) ?>?v=<?= Security::e($version) ?>" defer></script>
        <script type="module" src="<?= Security::e(Config::url('/public/assets/js/chat.js')) ?>?v=<?= Security::e($version) ?>"></script>
    <?php elseif ($activePage === 'admin'): ?>
        <script type="module" src="<?= Security::e(Config::url('/public/assets/js/admin.js')) ?>?v=<?= Security::e($version) ?>"></script>
    <?php endif; ?>
</body>
</html>
