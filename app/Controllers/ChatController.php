<?php
// app/Controllers/ChatController.php

declare(strict_types=1);

namespace App\Controllers;

use App\Core\Config;
use App\Core\Response;
use App\Core\Security;
use App\Core\View;
use App\Models\Attachment;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\Provider;
use App\Models\Setting;
use App\Services\AiClientService;
use App\Services\TokenVramService;

final class ChatController
{
    public function index(): void
    {
        View::render('chat/index', [
            'pageTitle' => 'My Code Desk',
            'currentUser' => Security::currentUser(),
            'activePage' => 'chat',
        ], 'layouts/main');
    }

    public function bootstrap(): void
    {
        $userId = (int) Security::currentUserId();
        $providers = Provider::allPublic(true);
        $conversations = Conversation::allForUser($userId);
        $settings = Setting::publicSettings();

        Response::json([
            'ok' => true,
            'user' => Security::currentUser(),
            'providers' => $providers,
            'conversations' => $conversations,
            'settings' => $settings,
        ]);
    }

    public function listConversations(): void
    {
        $userId = (int) Security::currentUserId();
        Response::json([
            'ok' => true,
            'conversations' => Conversation::allForUser($userId),
        ]);
    }

    public function createConversation(): void
    {
        $userId = (int) Security::currentUserId();
        $body = Response::readJsonBody();

        $providerId = !empty($body['provider_id']) ? (int) $body['provider_id'] : null;
        $provider = $providerId !== null ? Provider::find($providerId) : Provider::findDefault();

        $systemInstruction = isset($body['system_instruction'])
            ? (string) $body['system_instruction']
            : (($provider['default_system_instruction'] ?? '') !== ''
                ? (string) $provider['default_system_instruction']
                : Setting::get('default_system_instruction', ''));

        $conversationId = Conversation::create($userId, [
            'provider_id' => $provider ? (int) $provider['id'] : null,
            'title' => (string) ($body['title'] ?? 'New Conversation'),
            'system_instruction' => $systemInstruction,
            'reasoning_level' => (string) ($body['reasoning_level'] ?? ($provider['default_reasoning_level'] ?? 'medium')),
            'temperature' => $body['temperature'] ?? ($provider['default_temperature'] ?? 0.2),
            'top_p' => $body['top_p'] ?? ($provider['default_top_p'] ?? 0.95),
            'max_output_tokens' => $body['max_output_tokens'] ?? null,
            'context_window_override' => $body['context_window_override'] ?? null,
        ]);

        $conversation = Conversation::findForUser($conversationId, $userId);
        Response::json([
            'ok' => true,
            'conversation' => $conversation,
            'messages' => [],
            'attachments' => [],
        ], 201);
    }

    /** @param array<string, string> $params */
    public function getConversation(array $params): void
    {
        $userId = (int) Security::currentUserId();
        $id = (int) ($params['id'] ?? 0);
        $conversation = Conversation::findForUser($id, $userId);

        if ($conversation === null) {
            Response::error('Conversation not found.', 404);
        }

        $messages = Message::forConversation($id);
        $attachments = Attachment::forConversation($id);
        $provider = !empty($conversation['provider_id'])
            ? Provider::find((int) $conversation['provider_id'])
            : Provider::findDefault();

        $promptTokens = $this->calculateConversationPromptTokens($conversation, $messages, $attachments, '');
        $vram = $provider !== null
            ? TokenVramService::estimateVramUsage($provider, $promptTokens, $conversation['context_window_override'])
            : null;

        Response::json([
            'ok' => true,
            'conversation' => $conversation,
            'messages' => $messages,
            'attachments' => $attachments,
            'vram' => $vram,
        ]);
    }

    /** @param array<string, string> $params */
    public function updateConversation(array $params): void
    {
        $userId = (int) Security::currentUserId();
        $id = (int) ($params['id'] ?? 0);
        $body = Response::readJsonBody();

        if (!Conversation::update($id, $userId, $body)) {
            Response::error('Conversation not found.', 404);
        }

        Response::json([
            'ok' => true,
            'conversation' => Conversation::findForUser($id, $userId),
        ]);
    }

    /** @param array<string, string> $params */
    public function deleteConversation(array $params): void
    {
        $userId = (int) Security::currentUserId();
        $id = (int) ($params['id'] ?? 0);
        $conversation = Conversation::findForUser($id, $userId);

        if ($conversation === null) {
            Response::error('Conversation not found.', 404);
        }

        Attachment::deleteDiskFilesForConversation($id);
        Conversation::delete($id, $userId);

        $convDir = Config::uploadsPath('conv_' . $id);
        if (is_dir($convDir)) {
            @rmdir($convDir);
        }

        Response::json(['ok' => true]);
    }

    /** @param array<string, string> $params */
    public function uploadAttachment(array $params): void
    {
        $userId = (int) Security::currentUserId();
        $conversationId = (int) ($params['id'] ?? 0);
        $conversation = Conversation::findForUser($conversationId, $userId);

        if ($conversation === null) {
            Response::error('Conversation not found.', 404);
        }

        if (empty($_FILES['file']) || !is_array($_FILES['file'])) {
            Response::error('No file uploaded.', 400);
        }

        $file = $_FILES['file'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            Response::error('File upload failed with error code ' . (int) ($file['error'] ?? -1), 400);
        }

        $maxMb = max(1, Setting::getInt('max_upload_size_mb', 10));
        $fileSize = (int) ($file['size'] ?? 0);
        if ($fileSize <= 0 || $fileSize > ($maxMb * 1024 * 1024)) {
            Response::error("File size must be between 1 byte and {$maxMb} MB.", 400);
        }

        $originalName = Security::sanitizeFilename((string) ($file['name'] ?? 'file'));
        $ext = strtolower((string) pathinfo($originalName, PATHINFO_EXTENSION));
        // Support dotfiles such as .htaccess, .env, Dockerfile, Makefile.
        if ($ext === '') {
            $lowerName = strtolower($originalName);
            $ext = ltrim($lowerName, '.');
        }

        $fileKind = Security::classifyExtension($ext);
        if ($fileKind === null) {
            Response::error("Unsupported file extension: .{$ext}", 400);
        }

        $tmpName = (string) ($file['tmp_name'] ?? '');
        if ($tmpName === '' || !is_uploaded_file($tmpName)) {
            Response::error('Invalid upload payload.', 400);
        }

        $mimeType = 'application/octet-stream';
        if (function_exists('finfo_open')) {
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            if ($finfo !== false) {
                $detected = finfo_file($finfo, $tmpName);
                finfo_close($finfo);
                if (is_string($detected) && $detected !== '') {
                    $mimeType = $detected;
                }
            }
        }

        $convFolder = 'conv_' . $conversationId;
        $targetDir = Config::uploadsPath($convFolder);
        if (!is_dir($targetDir) && !@mkdir($targetDir, 0755, true)) {
            Response::error('Failed to create upload directory.', 500);
        }

        $storedName = bin2hex(random_bytes(16)) . '.' . ($ext !== '' ? preg_replace('/[^a-z0-9]/', '', $ext) : 'bin');
        $relativePath = $convFolder . '/' . $storedName;
        $absolutePath = Config::uploadsPath($relativePath);

        if (!move_uploaded_file($tmpName, $absolutePath)) {
            Response::error('Failed to store uploaded file.', 500);
        }

        $hash = hash_file('sha256', $absolutePath) ?: null;
        if ($fileKind === 'image') {
            $estimatedTokens = TokenVramService::estimateImageTokens($fileSize);
        } else {
            $rawContent = (string) (@file_get_contents($absolutePath) ?: '');
            $estimatedTokens = TokenVramService::estimateTextTokens($rawContent, $fileKind === 'code');
        }

        $attachmentId = Attachment::create([
            'conversation_id' => $conversationId,
            'message_id' => null,
            'user_id' => $userId,
            'original_name' => $originalName,
            'stored_name' => $storedName,
            'mime_type' => $mimeType,
            'extension' => $ext,
            'file_kind' => $fileKind,
            'file_size' => $fileSize,
            'estimated_tokens' => $estimatedTokens,
            'storage_path' => $relativePath,
            'sha256_hash' => $hash,
        ]);

        Response::json([
            'ok' => true,
            'attachment' => Attachment::findForUser($attachmentId, $userId),
        ], 201);
    }

    /** @param array<string, string> $params */
    public function downloadAttachment(array $params): void
    {
        $userId = (int) Security::currentUserId();
        $id = (int) ($params['id'] ?? 0);
        $attachment = Attachment::findForUser($id, $userId);

        if ($attachment === null) {
            Response::error('Attachment not found.', 404);
        }

        $path = Attachment::absolutePath($attachment);
        if ($path === '' || !is_file($path)) {
            Response::error('Attachment file missing on disk.', 404);
        }

        $disposition = ($attachment['file_kind'] ?? '') === 'image' ? 'inline' : 'attachment';
        $safeName = str_replace('"', '', (string) $attachment['original_name']);

        header('Content-Type: ' . (string) $attachment['mime_type']);
        header('Content-Disposition: ' . $disposition . '; filename="' . $safeName . '"');
        header('Content-Length: ' . (int) filesize($path));
        header('X-Content-Type-Options: nosniff');
        readfile($path);
        exit;
    }

    /** @param array<string, string> $params */
    public function deleteAttachment(array $params): void
    {
        $userId = (int) Security::currentUserId();
        $id = (int) ($params['id'] ?? 0);

        if (!Attachment::deleteForUser($id, $userId)) {
            Response::error('Attachment not found.', 404);
        }

        Response::json(['ok' => true]);
    }

    /** @param array<string, string> $params */
    public function deleteMessage(array $params): void
    {
        $userId = (int) Security::currentUserId();
        $conversationId = (int) ($params['id'] ?? 0);
        $messageId = (int) ($params['messageId'] ?? 0);

        $conversation = Conversation::findForUser($conversationId, $userId);
        if ($conversation === null) {
            Response::error('Conversation not found.', 404);
        }

        $attachments = Attachment::forConversation($conversationId);
        foreach ($attachments as $att) {
            if ((int) ($att['message_id'] ?? 0) === $messageId) {
                $abs = Attachment::absolutePath($att);
                if ($abs !== '' && is_file($abs)) {
                    @unlink($abs);
                }
            }
        }

        Message::delete($messageId, $conversationId);
        Response::json(['ok' => true]);
    }

    /** @param array<string, string> $params */
    public function streamMessage(array $params): void
    {
        $userId = (int) Security::currentUserId();
        $conversationId = (int) ($params['id'] ?? 0);
        $conversation = Conversation::findForUser($conversationId, $userId);

        if ($conversation === null) {
            Response::error('Conversation not found.', 404);
        }

        $body = Response::readJsonBody();
        $prompt = trim((string) ($body['content'] ?? ''));
        $attachmentIds = isset($body['attachment_ids']) && is_array($body['attachment_ids'])
            ? array_map('intval', $body['attachment_ids'])
            : [];

        $providerId = !empty($body['provider_id'])
            ? (int) $body['provider_id']
            : (!empty($conversation['provider_id']) ? (int) $conversation['provider_id'] : null);

        $provider = $providerId !== null ? Provider::find($providerId) : Provider::findDefault();
        if ($provider === null || empty($provider['is_active'])) {
            Response::error('No active AI provider configured. Please add a model in Admin.', 400);
        }

        $drafts = Attachment::draftsForConversation($conversationId, $userId);
        if ($attachmentIds !== []) {
            $drafts = array_values(array_filter(
                $drafts,
                static fn (array $att): bool => in_array((int) $att['id'], $attachmentIds, true)
            ));
        }

        if ($prompt === '' && $drafts === []) {
            Response::error('Please enter a message or attach a file.', 400);
        }

        // Persist per-conversation overrides if sent alongside the prompt.
        $convPatch = ['provider_id' => (int) $provider['id']];
        foreach (['system_instruction', 'reasoning_level', 'temperature', 'top_p', 'max_output_tokens', 'context_window_override'] as $field) {
            if (array_key_exists($field, $body)) {
                $convPatch[$field] = $body[$field];
            }
        }
        if (($conversation['title'] ?? '') === 'New Conversation' && $prompt !== '') {
            $firstLine = trim(strtok($prompt, "\r\n") ?: $prompt);
            $convPatch['title'] = mb_substr($firstLine, 0, 72);
        }
        Conversation::update($conversationId, $userId, $convPatch);
        $conversation = Conversation::findForUser($conversationId, $userId) ?? $conversation;

        $userEstimatedTokens = TokenVramService::estimateTextTokens($prompt);
        foreach ($drafts as $att) {
            $userEstimatedTokens += (int) ($att['estimated_tokens'] ?? 0);
        }

        $userMessageId = Message::create([
            'conversation_id' => $conversationId,
            'role' => 'user',
            'content' => $prompt,
            'provider_id' => (int) $provider['id'],
            'model_name_snapshot' => (string) $provider['model_name'],
            'estimated_tokens' => $userEstimatedTokens,
        ]);

        if ($drafts !== []) {
            Attachment::attachToMessage(
                array_map(static fn (array $a): int => (int) $a['id'], $drafts),
                $userMessageId,
                $conversationId,
                $userId
            );
        }

        $historyMessages = Message::forConversation($conversationId);
        $allAttachments = Attachment::forConversation($conversationId);
        $attachmentsByMessage = [];
        foreach ($allAttachments as $att) {
            if ($att['message_id'] !== null) {
                $attachmentsByMessage[(int) $att['message_id']][] = $att;
            }
        }

        $estimatedPromptTokens = $this->calculateConversationPromptTokens($conversation, $historyMessages, $allAttachments, '');

        // Release PHP session lock before starting a long-lived SSE stream.
        session_write_close();
        Response::startSse();

        $streamCompleted = false;
        register_shutdown_function(static function () use (&$streamCompleted): void {
            if ($streamCompleted) {
                return;
            }
            $lastErr = error_get_last();
            if ($lastErr !== null && in_array($lastErr['type'], [E_ERROR, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR], true)) {
                Response::sendSseEvent('error', [
                    'message' => 'Server PHP error: ' . $lastErr['message'],
                ]);
            }
        });

        Response::sendSseEvent('start', [
            'conversation' => $conversation,
            'user_message' => Message::find($userMessageId),
            'user_attachments' => $attachmentsByMessage[$userMessageId] ?? [],
            'estimated_prompt_tokens' => $estimatedPromptTokens,
            'provider' => Provider::toPublicArray($provider),
        ]);

        try {
            $result = AiClientService::streamChat(
                $provider,
                $conversation,
                $historyMessages,
                $attachmentsByMessage,
                static function (string $delta): void {
                    Response::sendSseEvent('delta', ['text' => $delta]);
                },
                static function (string $reasoningDelta): void {
                    Response::sendSseEvent('reasoning', ['text' => $reasoningDelta]);
                },
                static function (): void {
                    echo ": ping\n\n";
                    if (ob_get_level() > 0) {
                        @ob_flush();
                    }
                    flush();
                }
            );

            $assistantEstimated = TokenVramService::estimateTextTokens($result['content'])
                + TokenVramService::estimateTextTokens($result['reasoning']);

            $assistantMessageId = Message::create([
                'conversation_id' => $conversationId,
                'role' => 'assistant',
                'content' => $result['content'],
                'reasoning_content' => $result['reasoning'],
                'provider_id' => (int) $provider['id'],
                'model_name_snapshot' => (string) $provider['model_name'],
                'estimated_tokens' => $assistantEstimated,
                'real_prompt_tokens' => $result['prompt_tokens'],
                'real_completion_tokens' => $result['completion_tokens'],
                'generation_ms' => $result['generation_ms'],
            ]);

            $usedPromptTokens = $result['prompt_tokens'] ?? $estimatedPromptTokens;
            $usedCompletionTokens = $result['completion_tokens'] ?? $assistantEstimated;
            Conversation::recordTokenUsage(
                $conversationId,
                $userId,
                $usedPromptTokens,
                $usedCompletionTokens,
                $result['prompt_tokens']
            );

            $updatedConv = Conversation::findForUser($conversationId, $userId);
            $updatedMessages = Message::forConversation($conversationId);
            $nextPromptTokens = $this->calculateConversationPromptTokens($updatedConv ?? $conversation, $updatedMessages, $allAttachments, '');
            $vram = TokenVramService::estimateVramUsage(
                $provider,
                $nextPromptTokens,
                $updatedConv['context_window_override'] ?? null
            );

            Response::sendSseEvent('done', [
                'assistant_message' => Message::find($assistantMessageId),
                'conversation' => $updatedConv,
                'vram' => $vram,
            ]);
            $streamCompleted = true;
        } catch (\Throwable $e) {
            $streamCompleted = true;
            Response::sendSseEvent('error', [
                'message' => $e->getMessage(),
            ]);
        }

        exit;
    }

    /**
     * @param array<string, mixed> $conversation
     * @param array<int, array<string, mixed>> $messages
     * @param array<int, array<string, mixed>> $attachments
     */
    private function calculateConversationPromptTokens(
        array $conversation,
        array $messages,
        array $attachments,
        string $draftText
    ): int {
        $total = TokenVramService::estimateTextTokens((string) ($conversation['system_instruction'] ?? ''));

        foreach ($messages as $msg) {
            $tokens = (int) ($msg['estimated_tokens'] ?? 0);
            if ($tokens <= 0) {
                $tokens = TokenVramService::estimateTextTokens((string) ($msg['content'] ?? ''));
            }
            $total += $tokens;
        }

        foreach ($attachments as $att) {
            // Draft attachments are not yet counted inside any saved message row.
            if ($att['message_id'] === null) {
                $total += (int) ($att['estimated_tokens'] ?? 0);
            }
        }

        if ($draftText !== '') {
            $total += TokenVramService::estimateTextTokens($draftText);
        }

        return $total;
    }
}