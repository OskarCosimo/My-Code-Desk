<?php
// app/Controllers/AuthController.php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Response;
use App\Core\Security;
use App\Core\View;
use App\Models\User;

final class AuthController
{
    public function showLogin(): void
    {
        if (Security::isLoggedIn()) {
            Response::redirect('/');
        }

        View::render('auth/login', [
            'pageTitle' => 'Sign In - My Code Desk',
            'error' => '',
            'username' => '',
        ], 'layouts/main');
    }

    public function login(): void
    {
        $username = trim((string) ($_POST['username'] ?? ''));
        $password = (string) ($_POST['password'] ?? '');

        if ($username === '' || $password === '') {
            View::render('auth/login', [
                'pageTitle' => 'Sign In - My Code Desk',
                'error' => 'Please enter both username and password.',
                'username' => $username,
            ], 'layouts/main');
            return;
        }

        $user = User::findByUsername($username);
        if (
            $user === null
            || empty($user['is_active'])
            || !Security::verifyPassword($password, (string) $user['password_hash'])
        ) {
            View::render('auth/login', [
                'pageTitle' => 'Sign In - My Code Desk',
                'error' => 'Invalid credentials.',
                'username' => $username,
            ], 'layouts/main');
            return;
        }

        Security::loginUser((int) $user['id'], (string) $user['username'], (string) $user['role']);
        User::updateLastLogin((int) $user['id']);

        Response::redirect('/');
    }

    public function logout(): void
    {
        Security::logoutUser();
        Response::redirect('/login');
    }
}