<?php
// app/Views/auth/login.php

use App\Core\Config;
use App\Core\Security;

$error = $error ?? '';
$username = $username ?? '';
?>
<div class="auth-shell">
    <div class="auth-card">
        <div class="auth-brand">
            <div class="brand-mark">MCD</div>
            <div>
                <h1>My Code Desk</h1>
                <p>Local &amp; API AI Coding Orchestrator</p>
            </div>
        </div>

        <?php if ($error !== ''): ?>
            <div class="alert alert-error"><?= Security::e($error) ?></div>
        <?php endif; ?>

        <form method="post" action="<?= Security::e(Config::url('/login')) ?>" class="auth-form">
            <input type="hidden" name="_csrf" value="<?= Security::e(Security::csrfToken()) ?>">

            <label class="field">
                <span>Username</span>
                <input
                    type="text"
                    name="username"
                    value="<?= Security::e($username) ?>"
                    autocomplete="username"
                    required
                    autofocus
                >
            </label>

            <label class="field">
                <span>Password</span>
                <input
                    type="password"
                    name="password"
                    autocomplete="current-password"
                    required
                >
            </label>

            <button type="submit" class="btn btn-primary btn-block">Sign In</button>
        </form>
    </div>
</div>