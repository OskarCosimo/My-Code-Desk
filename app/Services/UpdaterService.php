<?php
// app/Services/UpdaterService.php

declare(strict_types=1);

namespace App\Services;

use App\Core\Config;
use App\Core\Database;
use App\Core\Security;
use App\Models\Setting;
use RuntimeException;
use ZipArchive;

final class UpdaterService
{
    /** @return array<string, mixed> */
    public static function checkLatestRelease(): array
    {
        $repo = self::normalizeRepo(Setting::get('github_repo', ''));
        $currentVersion = Setting::get('app_version', Config::APP_VERSION);

        if ($repo === '') {
            return [
                'ok' => false,
                'error' => 'GitHub repository is not configured (expected format: owner/repo).',
                'current_version' => $currentVersion,
            ];
        }

        $apiUrl = "https://api.github.com/repos/{$repo}/releases/latest";
        $response = self::githubRequest($apiUrl);
        if (!$response['ok']) {
            return [
                'ok' => false,
                'error' => $response['error'],
                'current_version' => $currentVersion,
            ];
        }

        $data = json_decode((string) $response['body'], true);
        if (!is_array($data) || empty($data['tag_name'])) {
            return [
                'ok' => false,
                'error' => 'No valid GitHub release found.',
                'current_version' => $currentVersion,
            ];
        }

        $tag = (string) $data['tag_name'];
        $latestVersion = ltrim($tag, 'vV');
        $downloadUrl = '';

        // Prefer a release ZIP asset when attached; otherwise fall back to GitHub zipball_url.
        if (!empty($data['assets']) && is_array($data['assets'])) {
            foreach ($data['assets'] as $asset) {
                if (!is_array($asset)) {
                    continue;
                }
                $name = strtolower((string) ($asset['name'] ?? ''));
                if (str_ends_with($name, '.zip') && !empty($asset['browser_download_url'])) {
                    $downloadUrl = (string) $asset['browser_download_url'];
                    break;
                }
            }
        }
        if ($downloadUrl === '' && !empty($data['zipball_url'])) {
            $downloadUrl = (string) $data['zipball_url'];
        }

        return [
            'ok' => true,
            'repo' => $repo,
            'current_version' => $currentVersion,
            'latest_version' => $latestVersion,
            'tag_name' => $tag,
            'release_name' => (string) ($data['name'] ?? $tag),
            'published_at' => (string) ($data['published_at'] ?? ''),
            'changelog' => (string) ($data['body'] ?? ''),
            'download_url' => $downloadUrl,
            'html_url' => (string) ($data['html_url'] ?? ''),
            'update_available' => version_compare($latestVersion, ltrim($currentVersion, 'vV'), '>'),
        ];
    }

    /** @return array<string, mixed> */
    public static function applyUpdate(): array
    {
        if (!class_exists(ZipArchive::class)) {
            return ['ok' => false, 'error' => 'PHP ZipArchive extension is required for auto-updates.'];
        }

        $check = self::checkLatestRelease();
        if (empty($check['ok'])) {
            return $check;
        }
        if (empty($check['update_available'])) {
            return [
                'ok' => true,
                'updated' => false,
                'message' => 'Already on the latest version (' . $check['current_version'] . ').',
            ];
        }

        $downloadUrl = (string) ($check['download_url'] ?? '');
        if ($downloadUrl === '') {
            return ['ok' => false, 'error' => 'Release does not contain a downloadable ZIP archive.'];
        }

        $tmpDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'mcd_update_' . bin2hex(random_bytes(6));
        $zipFile = $tmpDir . DIRECTORY_SEPARATOR . 'release.zip';
        $extractDir = $tmpDir . DIRECTORY_SEPARATOR . 'extracted';

        if (!@mkdir($extractDir, 0755, true)) {
            return ['ok' => false, 'error' => 'Failed to create temporary update directory.'];
        }

        try {
            $dl = self::downloadFile($downloadUrl, $zipFile);
            if (!$dl['ok']) {
                throw new RuntimeException((string) $dl['error']);
            }

            $zip = new ZipArchive();
            if ($zip->open($zipFile) !== true) {
                throw new RuntimeException('Failed to open downloaded ZIP archive.');
            }

            for ($i = 0; $i < $zip->numFiles; $i++) {
                $entryName = (string) $zip->getNameIndex($i);
                if (str_contains($entryName, '..') || str_starts_with($entryName, '/') || str_starts_with($entryName, '\\')) {
                    $zip->close();
                    throw new RuntimeException('Archive contains unsafe file paths.');
                }
            }

            if (!$zip->extractTo($extractDir)) {
                $zip->close();
                throw new RuntimeException('Failed to extract ZIP archive.');
            }
            $zip->close();

            $sourceRoot = self::detectSourceRoot($extractDir);
            $appRoot = Config::rootPath();
            $backupDir = Config::rootPath('storage/backups/update_' . date('Ymd_His'));
            $copiedFiles = 0;

            self::syncDirectory($sourceRoot, $appRoot, $backupDir, $copiedFiles);
            self::runSchemaIfPresent($appRoot);

            $latestVersion = (string) $check['latest_version'];
            Setting::set('app_version', $latestVersion);

            self::removeDirectory($tmpDir);

            return [
                'ok' => true,
                'updated' => true,
                'version' => $latestVersion,
                'files_updated' => $copiedFiles,
                'message' => sprintf('Updated to version %s (%d files updated).', $latestVersion, $copiedFiles),
            ];
        } catch (\Throwable $e) {
            self::removeDirectory($tmpDir);
            return [
                'ok' => false,
                'error' => 'Update failed: ' . $e->getMessage(),
            ];
        }
    }

    public static function normalizeRepo(string $input): string
    {
        $trimmed = trim($input);
        if ($trimmed === '') {
            return '';
        }

        if (preg_match('#github\.com[:/]+([^/]+/[^/]+?)(?:\.git)?/?$#i', $trimmed, $m)) {
            return trim($m[1], '/');
        }

        if (preg_match('#^[a-zA-Z0-9._-]+/[a-zA-Z0-9._-]+$#', $trimmed)) {
            return $trimmed;
        }

        return '';
    }

    /** @return array{ok: bool, body?: string, error?: string} */
    private static function githubRequest(string $url): array
    {
        $ch = curl_init($url);
        if ($ch === false) {
            return ['ok' => false, 'error' => 'Unable to initialize cURL.'];
        }

        $headers = [
            'User-Agent: MyCodeDesk-Updater/' . Config::APP_VERSION,
            'Accept: application/vnd.github+json',
        ];
        $token = Security::decrypt(Setting::get('github_token_encrypted', ''));
        if ($token !== '') {
            $headers[] = 'Authorization: Bearer ' . $token;
        }

        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 20,
            CURLOPT_CONNECTTIMEOUT => 8,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_FOLLOWLOCATION => true,
        ]);

        $body = curl_exec($ch);
        $err = curl_error($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($body === false) {
            return ['ok' => false, 'error' => 'GitHub request failed: ' . $err];
        }
        if ($code >= 400) {
            return ['ok' => false, 'error' => sprintf('GitHub API returned HTTP %d.', $code)];
        }

        return ['ok' => true, 'body' => (string) $body];
    }

    /** @return array{ok: bool, error?: string} */
    private static function downloadFile(string $url, string $destPath): array
    {
        $fp = @fopen($destPath, 'wb');
        if ($fp === false) {
            return ['ok' => false, 'error' => 'Cannot write temporary ZIP file.'];
        }

        $ch = curl_init($url);
        if ($ch === false) {
            fclose($fp);
            return ['ok' => false, 'error' => 'Unable to initialize cURL download.'];
        }

        // GitHub /zipball/ endpoints reject 'application/octet-stream' with HTTP 415. Use standard wildcard accept.
        $acceptHeader = str_contains($url, '/releases/assets/')
            ? 'Accept: application/octet-stream'
            : 'Accept: application/vnd.github+json, */*';

        $headers = [
            'User-Agent: MyCodeDesk-Updater/' . Config::APP_VERSION,
            $acceptHeader,
        ];
        $token = Security::decrypt(Setting::get('github_token_encrypted', ''));
        if ($token !== '') {
            $headers[] = 'Authorization: Bearer ' . $token;
        }

        curl_setopt_array($ch, [
            CURLOPT_FILE => $fp,
            CURLOPT_TIMEOUT => 120,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_FOLLOWLOCATION => true,
        ]);

        $ok = curl_exec($ch);
        $err = curl_error($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        fclose($fp);

        if ($ok === false) {
            return ['ok' => false, 'error' => 'Download failed: ' . $err];
        }
        if ($code >= 400) {
            return ['ok' => false, 'error' => sprintf('Download returned HTTP %d.', $code)];
        }

        return ['ok' => true];
    }

    private static function detectSourceRoot(string $extractDir): string
    {
        $entries = array_values(array_filter(
            scandir($extractDir) ?: [],
            static fn (string $e): bool => $e !== '.' && $e !== '..'
        ));

        if (count($entries) === 1) {
            $candidate = $extractDir . DIRECTORY_SEPARATOR . $entries[0];
            if (is_dir($candidate)) {
                return $candidate;
            }
        }

        return $extractDir;
    }

    private static function syncDirectory(string $sourceRoot, string $appRoot, string $backupDir, int &$copiedFiles): void
    {
        $iterator = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($sourceRoot, \FilesystemIterator::SKIP_DOTS),
            \RecursiveIteratorIterator::SELF_FIRST
        );

        foreach ($iterator as $item) {
            /** @var \SplFileInfo $item */
            $subPath = str_replace('\\', '/', substr($item->getPathname(), strlen($sourceRoot) + 1));

            // Never overwrite runtime configuration, user uploads, SQLite database files, backups, or git metadata.
            if (
                $subPath === 'config/config.php'
                || $subPath === 'config/.installed'
                || str_starts_with($subPath, 'uploads/')
                || str_starts_with($subPath, 'storage/backups/')
                || str_ends_with($subPath, '.sqlite')
                || str_ends_with($subPath, '.sqlite-wal')
                || str_ends_with($subPath, '.sqlite-shm')
                || str_starts_with($subPath, '.git/')
                || $subPath === '.git'
                || $subPath === 'install.php'
            ) {
                continue;
            }

            $targetPath = $appRoot . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $subPath);
            if ($item->isDir()) {
                if (!is_dir($targetPath)) {
                    @mkdir($targetPath, 0755, true);
                }
                continue;
            }

            $targetDir = dirname($targetPath);
            if (!is_dir($targetDir)) {
                @mkdir($targetDir, 0755, true);
            }

            if (is_file($targetPath)) {
                $backupPath = $backupDir . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $subPath);
                $backupParent = dirname($backupPath);
                if (!is_dir($backupParent)) {
                    @mkdir($backupParent, 0755, true);
                }
                @copy($targetPath, $backupPath);
            }

            if (!@copy($item->getPathname(), $targetPath)) {
                throw new RuntimeException("Failed to write updated file: {$subPath}");
            }
            $copiedFiles++;
        }
    }

    private static function runSchemaIfPresent(string $appRoot): void
    {
        $filename = Database::isSqlite() ? 'schema.sqlite.sql' : 'schema.sql';
        $schemaFile = $appRoot . DIRECTORY_SEPARATOR . 'database' . DIRECTORY_SEPARATOR . $filename;
        if (!is_file($schemaFile)) {
            return;
        }

        $sql = file_get_contents($schemaFile);
        if ($sql === false || trim($sql) === '') {
            return;
        }

        // Schemas use IF NOT EXISTS and idempotent settings inserts.
        Database::connection()->exec($sql);
    }

    private static function removeDirectory(string $dir): void
    {
        if (!is_dir($dir)) {
            return;
        }

        $iterator = new \RecursiveIteratorIterator(
            new \RecursiveDirectoryIterator($dir, \FilesystemIterator::SKIP_DOTS),
            \RecursiveIteratorIterator::CHILD_FIRST
        );

        foreach ($iterator as $item) {
            /** @var \SplFileInfo $item */
            if ($item->isDir()) {
                @rmdir($item->getPathname());
            } else {
                @unlink($item->getPathname());
            }
        }

        @rmdir($dir);
    }
}
