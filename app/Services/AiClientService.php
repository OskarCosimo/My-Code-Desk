<?php
// app/Services/AiClientService.php

declare(strict_types=1);

namespace App\Services;

use App\Models\Attachment;
use App\Models\Provider;
use App\Models\Setting;
use RuntimeException;

final class AiClientService
{
    /**
     * Tests connectivity and attempts to list available models from the provider endpoint.
     *
     * @param array<string, mixed> $provider
     * @return array<string, mixed>
     */
    public static function testConnection(array $provider): array
    {
        $protocol = (string) ($provider['protocol'] ?? 'openai-mlx');
        $baseUrl = rtrim(trim((string) ($provider['base_url'] ?? '')), '/');
        $apiKey = Provider::decryptedApiKey($provider);

        if ($baseUrl === '') {
            if ($protocol === 'gemini') {
                $baseUrl = 'https://generativelanguage.googleapis.com/v1beta';
            } elseif ($protocol === 'ollama') {
                $baseUrl = 'http://127.0.0.1:11434';
            } else {
                $baseUrl = 'http://127.0.0.1:8080';
            }
        }

        $headers = self::parseExtraHeaders((string) ($provider['extra_headers_json'] ?? ''));

        if ($protocol === 'ollama') {
            $url = self::normalizeOllamaBaseUrl($baseUrl) . '/api/tags';
            if ($apiKey !== '') {
                $headers[] = 'Authorization: Bearer ' . $apiKey;
            }
        } elseif ($protocol === 'gemini') {
            if ($apiKey === '') {
                return ['ok' => false, 'error' => 'Gemini API key is required.', 'models' => []];
            }
            $url = $baseUrl . '/models?key=' . rawurlencode($apiKey);
        } else {
            $url = self::normalizeOpenAiBaseUrl($baseUrl) . '/models';
            if ($apiKey !== '') {
                $headers[] = 'Authorization: Bearer ' . $apiKey;
            }
        }

        $ch = curl_init($url);
        if ($ch === false) {
            return ['ok' => false, 'error' => 'Unable to initialize cURL.', 'models' => []];
        }

        $start = microtime(true);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 15,
            CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_FOLLOWLOCATION => true,
        ];
        if (self::shouldPreferIpv4($url)) {
            $opts[CURLOPT_IPRESOLVE] = CURL_IPRESOLVE_V4;
        }
        curl_setopt_array($ch, $opts);

        $body = curl_exec($ch);
        $curlErr = curl_error($ch);
        $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        $latencyMs = (int) round((microtime(true) - $start) * 1000);

        if ($body === false) {
            return [
                'ok' => false,
                'error' => 'Connection failed: ' . $curlErr,
                'latency_ms' => $latencyMs,
                'models' => [],
            ];
        }

        if ($httpCode >= 400) {
            return [
                'ok' => false,
                'error' => sprintf('Endpoint returned HTTP %d: %s', $httpCode, self::extractErrorMessage((string) $body)),
                'latency_ms' => $latencyMs,
                'models' => [],
            ];
        }

        $json = json_decode((string) $body, true);
        $models = [];

        if (is_array($json)) {
            if ($protocol === 'ollama' && isset($json['models']) && is_array($json['models'])) {
                foreach ($json['models'] as $m) {
                    if (is_array($m) && !empty($m['name'])) {
                        $models[] = (string) $m['name'];
                    }
                }
            } elseif ($protocol === 'gemini' && isset($json['models']) && is_array($json['models'])) {
                foreach ($json['models'] as $m) {
                    if (is_array($m) && !empty($m['name'])) {
                        $name = (string) $m['name'];
                        $models[] = str_starts_with($name, 'models/') ? substr($name, 7) : $name;
                    }
                }
            } elseif (isset($json['data']) && is_array($json['data'])) {
                foreach ($json['data'] as $m) {
                    if (is_array($m) && !empty($m['id'])) {
                        $models[] = (string) $m['id'];
                    }
                }
            }
        }

        return [
            'ok' => true,
            'http_code' => $httpCode,
            'latency_ms' => $latencyMs,
            'models' => array_values(array_unique($models)),
        ];
    }

    /**
     * Streams a chat completion and invokes callbacks as chunks arrive.
     *
     * @param array<string, mixed> $provider
     * @param array<string, mixed> $conversation
     * @param array<int, array<string, mixed>> $historyMessages
     * @param array<int, array<string, mixed>> $attachmentsByMessageId
     * @param callable(string $text): void $onContent
     * @param callable(string $text): void $onReasoning
     * @param ?callable(): void $onHeartbeat
     * @return array{content: string, reasoning: string, prompt_tokens: ?int, completion_tokens: ?int, generation_ms: int}
     */
    public static function streamChat(
        array $provider,
        array $conversation,
        array $historyMessages,
        array $attachmentsByMessageId,
        callable $onContent,
        callable $onReasoning,
        ?callable $onHeartbeat = null
    ): array {
        $protocol = (string) ($provider['protocol'] ?? 'openai-mlx');
        $startTime = microtime(true);

        if ($protocol === 'ollama') {
            $result = self::streamOllama($provider, $conversation, $historyMessages, $attachmentsByMessageId, $onContent, $onReasoning, $onHeartbeat);
        } elseif ($protocol === 'gemini') {
            $result = self::streamGemini($provider, $conversation, $historyMessages, $attachmentsByMessageId, $onContent, $onReasoning, $onHeartbeat);
        } else {
            $result = self::streamOpenAiCompatible($provider, $conversation, $historyMessages, $attachmentsByMessageId, $onContent, $onReasoning, $onHeartbeat);
        }

        $result['generation_ms'] = (int) round((microtime(true) - $startTime) * 1000);
        return $result;
    }

    /**
     * Builds the text body of a message including embedded code/text attachments.
     *
     * @param array<int, array<string, mixed>> $attachments
     */
    public static function composeTextWithAttachments(string $baseText, array $attachments): string
    {
        $parts = [];
        $trimmedBase = trim($baseText);
        if ($trimmedBase !== '') {
            $parts[] = $trimmedBase;
        }

        foreach ($attachments as $att) {
            if (($att['file_kind'] ?? '') === 'image') {
                continue;
            }
            $content = Attachment::readTextContent($att);
            if ($content === '') {
                continue;
            }
            $name = (string) ($att['original_name'] ?? 'file.txt');
            $ext = strtolower((string) ($att['extension'] ?? 'text'));
            $parts[] = "Attached file: `{$name}`\n```{$ext}\n{$content}\n```";
        }

        return implode("\n\n", $parts);
    }

    /**
     * @param array<string, mixed> $provider
     * @param array<string, mixed> $conversation
     * @param array<int, array<string, mixed>> $historyMessages
     * @param array<int, array<string, mixed>> $attachmentsByMessageId
     * @param callable(string): void $onContent
     * @param callable(string): void $onReasoning
     * @param ?callable(): void $onHeartbeat
     * @return array{content: string, reasoning: string, prompt_tokens: ?int, completion_tokens: ?int}
     */
    private static function streamOllama(
        array $provider,
        array $conversation,
        array $historyMessages,
        array $attachmentsByMessageId,
        callable $onContent,
        callable $onReasoning,
        ?callable $onHeartbeat
    ): array {
        $url = self::normalizeOllamaBaseUrl((string) $provider['base_url']) . '/api/chat';
        $apiKey = Provider::decryptedApiKey($provider);
        $supportsVision = !empty($provider['supports_vision']);

        $messages = [];
        $systemPrompt = trim((string) ($conversation['system_instruction'] ?? ''));
        if ($systemPrompt === '') {
            $systemPrompt = trim((string) ($provider['default_system_instruction'] ?? ''));
        }
        if ($systemPrompt !== '') {
            $messages[] = ['role' => 'system', 'content' => $systemPrompt];
        }

        foreach ($historyMessages as $msg) {
            $msgId = (int) ($msg['id'] ?? 0);
            $atts = $attachmentsByMessageId[$msgId] ?? [];
            $text = self::composeTextWithAttachments((string) ($msg['content'] ?? ''), $atts);

            $entry = [
                'role' => (string) $msg['role'],
                'content' => $text,
            ];

            if ($supportsVision && $msg['role'] === 'user') {
                $images = [];
                foreach ($atts as $att) {
                    if (($att['file_kind'] ?? '') === 'image') {
                        $b64 = Attachment::readBase64($att);
                        if ($b64 !== '') {
                            $images[] = $b64;
                        }
                    }
                }
                if ($images !== []) {
                    $entry['images'] = $images;
                }
            }

            $messages[] = $entry;
        }

        $numCtx = !empty($conversation['context_window_override'])
            ? (int) $conversation['context_window_override']
            : (int) ($provider['context_window'] ?? 8192);
        $maxOut = !empty($conversation['max_output_tokens'])
            ? (int) $conversation['max_output_tokens']
            : (int) ($provider['max_output_tokens'] ?? 4096);

        $payload = [
            'model' => (string) $provider['model_name'],
            'messages' => $messages,
            'stream' => true,
            'keep_alive' => (string) ($provider['keep_alive'] ?? '10m'),
            'options' => [
                'temperature' => (float) ($conversation['temperature'] ?? $provider['default_temperature'] ?? 0.2),
                'top_p' => (float) ($conversation['top_p'] ?? $provider['default_top_p'] ?? 0.95),
                'num_ctx' => $numCtx,
                'num_predict' => $maxOut,
            ],
        ];

        $reasoningLevel = strtolower((string) ($conversation['reasoning_level'] ?? 'medium'));
        if (!empty($provider['supports_reasoning']) && ($provider['reasoning_param'] ?? '') === 'ollama_think') {
            $payload['think'] = !in_array($reasoningLevel, ['off', 'none'], true);
        }

        $payload = self::mergeExtraBody($payload, (string) ($provider['extra_body_json'] ?? ''));

        $headers = array_merge(
            ['Content-Type: application/json'],
            self::parseExtraHeaders((string) ($provider['extra_headers_json'] ?? ''))
        );
        if ($apiKey !== '') {
            $headers[] = 'Authorization: Bearer ' . $apiKey;
        }

        $fullContent = '';
        $fullReasoning = '';
        $promptTokens = null;
        $completionTokens = null;
        $inThinkTag = false;
        $thinkRemainder = '';

        self::executeStreamingPost($url, $headers, $payload, static function (string $line) use (
            &$fullContent,
            &$fullReasoning,
            &$promptTokens,
            &$completionTokens,
            &$inThinkTag,
            &$thinkRemainder,
            $onContent,
            $onReasoning
        ): void {
            $trimmed = trim($line);
            if ($trimmed === '') {
                return;
            }
            $chunk = json_decode($trimmed, true);
            if (!is_array($chunk)) {
                return;
            }
            if (!empty($chunk['error'])) {
                throw new RuntimeException((string) $chunk['error']);
            }

            if (isset($chunk['message']['thinking']) && $chunk['message']['thinking'] !== '') {
                $r = (string) $chunk['message']['thinking'];
                $fullReasoning .= $r;
                $onReasoning($r);
            }

            if (isset($chunk['message']['content']) && $chunk['message']['content'] !== '') {
                self::routeTextWithThinkTags(
                    (string) $chunk['message']['content'],
                    $inThinkTag,
                    $thinkRemainder,
                    $fullContent,
                    $fullReasoning,
                    $onContent,
                    $onReasoning
                );
            }

            if (isset($chunk['prompt_eval_count'])) {
                $promptTokens = (int) $chunk['prompt_eval_count'];
            }
            if (isset($chunk['eval_count'])) {
                $completionTokens = (int) $chunk['eval_count'];
            }
        }, $onHeartbeat);

        self::flushThinkRemainder($inThinkTag, $thinkRemainder, $fullContent, $fullReasoning, $onContent, $onReasoning);

        return [
            'content' => $fullContent,
            'reasoning' => $fullReasoning,
            'prompt_tokens' => $promptTokens,
            'completion_tokens' => $completionTokens,
        ];
    }

    /**
     * @param array<string, mixed> $provider
     * @param array<string, mixed> $conversation
     * @param array<int, array<string, mixed>> $historyMessages
     * @param array<int, array<string, mixed>> $attachmentsByMessageId
     * @param callable(string): void $onContent
     * @param callable(string): void $onReasoning
     * @param ?callable(): void $onHeartbeat
     * @return array{content: string, reasoning: string, prompt_tokens: ?int, completion_tokens: ?int}
     */
    private static function streamOpenAiCompatible(
        array $provider,
        array $conversation,
        array $historyMessages,
        array $attachmentsByMessageId,
        callable $onContent,
        callable $onReasoning,
        ?callable $onHeartbeat
    ): array {
        $url = self::normalizeOpenAiBaseUrl((string) $provider['base_url']) . '/chat/completions';
        $apiKey = Provider::decryptedApiKey($provider);
        $supportsVision = !empty($provider['supports_vision']);

        $messages = [];
        $systemPrompt = trim((string) ($conversation['system_instruction'] ?? ''));
        if ($systemPrompt === '') {
            $systemPrompt = trim((string) ($provider['default_system_instruction'] ?? ''));
        }
        if ($systemPrompt !== '') {
            $messages[] = ['role' => 'system', 'content' => $systemPrompt];
        }

        foreach ($historyMessages as $msg) {
            $msgId = (int) ($msg['id'] ?? 0);
            $atts = $attachmentsByMessageId[$msgId] ?? [];
            $text = self::composeTextWithAttachments((string) ($msg['content'] ?? ''), $atts);

            $imageParts = [];
            if ($supportsVision && $msg['role'] === 'user') {
                foreach ($atts as $att) {
                    if (($att['file_kind'] ?? '') === 'image') {
                        $b64 = Attachment::readBase64($att);
                        if ($b64 !== '') {
                            $mime = (string) ($att['mime_type'] ?? 'image/png');
                            $imageParts[] = [
                                'type' => 'image_url',
                                'image_url' => [
                                    'url' => 'data:' . $mime . ';base64,' . $b64,
                                ],
                            ];
                        }
                    }
                }
            }

            if ($imageParts !== []) {
                $contentParts = [];
                if ($text !== '') {
                    $contentParts[] = ['type' => 'text', 'text' => $text];
                }
                foreach ($imageParts as $imgPart) {
                    $contentParts[] = $imgPart;
                }
                $messages[] = [
                    'role' => (string) $msg['role'],
                    'content' => $contentParts,
                ];
            } else {
                $messages[] = [
                    'role' => (string) $msg['role'],
                    'content' => $text,
                ];
            }
        }

        $maxOut = !empty($conversation['max_output_tokens'])
            ? (int) $conversation['max_output_tokens']
            : (int) ($provider['max_output_tokens'] ?? 4096);

        $payload = [
            'model' => (string) $provider['model_name'],
            'messages' => $messages,
            'stream' => true,
            'temperature' => (float) ($conversation['temperature'] ?? $provider['default_temperature'] ?? 0.2),
            'top_p' => (float) ($conversation['top_p'] ?? $provider['default_top_p'] ?? 0.95),
            'max_tokens' => $maxOut,
            'stream_options' => ['include_usage' => true],
        ];

        $reasoningLevel = strtolower((string) ($conversation['reasoning_level'] ?? 'medium'));
        if (!empty($provider['supports_reasoning']) && ($provider['reasoning_param'] ?? '') === 'openai_effort') {
            if (in_array($reasoningLevel, ['low', 'medium', 'high'], true)) {
                $payload['reasoning_effort'] = $reasoningLevel;
            }
        }

        $payload = self::mergeExtraBody($payload, (string) ($provider['extra_body_json'] ?? ''));

        $headers = array_merge(
            ['Content-Type: application/json'],
            self::parseExtraHeaders((string) ($provider['extra_headers_json'] ?? ''))
        );
        if ($apiKey !== '') {
            $headers[] = 'Authorization: Bearer ' . $apiKey;
        }

        $fullContent = '';
        $fullReasoning = '';
        $promptTokens = null;
        $completionTokens = null;
        $inThinkTag = false;
        $thinkRemainder = '';

        self::executeStreamingPost($url, $headers, $payload, static function (string $line) use (
            &$fullContent,
            &$fullReasoning,
            &$promptTokens,
            &$completionTokens,
            &$inThinkTag,
            &$thinkRemainder,
            $onContent,
            $onReasoning
        ): void {
            $trimmed = trim($line);
            if ($trimmed === '' || !str_starts_with($trimmed, 'data:')) {
                return;
            }

            $dataStr = trim(substr($trimmed, 5));
            if ($dataStr === '' || $dataStr === '[DONE]') {
                return;
            }

            $chunk = json_decode($dataStr, true);
            if (!is_array($chunk)) {
                return;
            }
            if (isset($chunk['error']['message'])) {
                throw new RuntimeException((string) $chunk['error']['message']);
            }

            $delta = $chunk['choices'][0]['delta'] ?? null;
            if (is_array($delta)) {
                $reasoningDelta = $delta['reasoning_content'] ?? $delta['reasoning'] ?? null;
                if (is_string($reasoningDelta) && $reasoningDelta !== '') {
                    $fullReasoning .= $reasoningDelta;
                    $onReasoning($reasoningDelta);
                }

                if (isset($delta['content']) && is_string($delta['content']) && $delta['content'] !== '') {
                    self::routeTextWithThinkTags(
                        $delta['content'],
                        $inThinkTag,
                        $thinkRemainder,
                        $fullContent,
                        $fullReasoning,
                        $onContent,
                        $onReasoning
                    );
                }
            }

            if (isset($chunk['usage']) && is_array($chunk['usage'])) {
                if (isset($chunk['usage']['prompt_tokens'])) {
                    $promptTokens = (int) $chunk['usage']['prompt_tokens'];
                }
                if (isset($chunk['usage']['completion_tokens'])) {
                    $completionTokens = (int) $chunk['usage']['completion_tokens'];
                }
            }
        }, $onHeartbeat);

        self::flushThinkRemainder($inThinkTag, $thinkRemainder, $fullContent, $fullReasoning, $onContent, $onReasoning);

        return [
            'content' => $fullContent,
            'reasoning' => $fullReasoning,
            'prompt_tokens' => $promptTokens,
            'completion_tokens' => $completionTokens,
        ];
    }

    /**
     * @param array<string, mixed> $provider
     * @param array<string, mixed> $conversation
     * @param array<int, array<string, mixed>> $historyMessages
     * @param array<int, array<string, mixed>> $attachmentsByMessageId
     * @param callable(string): void $onContent
     * @param callable(string): void $onReasoning
     * @param ?callable(): void $onHeartbeat
     * @return array{content: string, reasoning: string, prompt_tokens: ?int, completion_tokens: ?int}
     */
    private static function streamGemini(
        array $provider,
        array $conversation,
        array $historyMessages,
        array $attachmentsByMessageId,
        callable $onContent,
        callable $onReasoning,
        ?callable $onHeartbeat
    ): array {
        $apiKey = Provider::decryptedApiKey($provider);
        if ($apiKey === '') {
            throw new RuntimeException('Gemini API key is missing.');
        }

        $baseUrl = rtrim((string) $provider['base_url'], '/');
        if ($baseUrl === '') {
            $baseUrl = 'https://generativelanguage.googleapis.com/v1beta';
        }
        $modelName = (string) $provider['model_name'];
        $url = $baseUrl . '/models/' . rawurlencode($modelName) . ':streamGenerateContent?alt=sse&key=' . rawurlencode($apiKey);

        $contents = [];
        foreach ($historyMessages as $msg) {
            $role = (string) $msg['role'];
            if ($role === 'system') {
                continue;
            }
            $msgId = (int) ($msg['id'] ?? 0);
            $atts = $attachmentsByMessageId[$msgId] ?? [];
            $text = self::composeTextWithAttachments((string) ($msg['content'] ?? ''), $atts);

            $parts = [];
            if ($text !== '') {
                $parts[] = ['text' => $text];
            }

            if ($role === 'user' && !empty($provider['supports_vision'])) {
                foreach ($atts as $att) {
                    if (($att['file_kind'] ?? '') === 'image') {
                        $b64 = Attachment::readBase64($att);
                        if ($b64 !== '') {
                            $parts[] = [
                                'inlineData' => [
                                    'mimeType' => (string) ($att['mime_type'] ?? 'image/png'),
                                    'data' => $b64,
                                ],
                            ];
                        }
                    }
                }
            }

            if ($parts !== []) {
                $contents[] = [
                    'role' => $role === 'assistant' ? 'model' : 'user',
                    'parts' => $parts,
                ];
            }
        }

        $maxOut = !empty($conversation['max_output_tokens'])
            ? (int) $conversation['max_output_tokens']
            : (int) ($provider['max_output_tokens'] ?? 4096);

        $generationConfig = [
            'temperature' => (float) ($conversation['temperature'] ?? $provider['default_temperature'] ?? 0.2),
            'topP' => (float) ($conversation['top_p'] ?? $provider['default_top_p'] ?? 0.95),
            'maxOutputTokens' => $maxOut,
        ];

        $reasoningLevel = strtolower((string) ($conversation['reasoning_level'] ?? 'medium'));
        if (!empty($provider['supports_reasoning']) && ($provider['reasoning_param'] ?? '') === 'gemini_budget') {
            $budgetMap = [
                'off' => 0,
                'low' => 1024,
                'medium' => 4096,
                'high' => 8192,
            ];
            if (array_key_exists($reasoningLevel, $budgetMap)) {
                $generationConfig['thinkingConfig'] = [
                    'thinkingBudget' => $budgetMap[$reasoningLevel],
                ];
            }
        }

        $payload = [
            'contents' => $contents,
            'generationConfig' => $generationConfig,
        ];

        $systemPrompt = trim((string) ($conversation['system_instruction'] ?? ''));
        if ($systemPrompt === '') {
            $systemPrompt = trim((string) ($provider['default_system_instruction'] ?? ''));
        }
        if ($systemPrompt !== '') {
            $payload['systemInstruction'] = [
                'parts' => [['text' => $systemPrompt]],
            ];
        }

        $payload = self::mergeExtraBody($payload, (string) ($provider['extra_body_json'] ?? ''));
        $headers = array_merge(
            ['Content-Type: application/json'],
            self::parseExtraHeaders((string) ($provider['extra_headers_json'] ?? ''))
        );

        $fullContent = '';
        $fullReasoning = '';
        $promptTokens = null;
        $completionTokens = null;

        self::executeStreamingPost($url, $headers, $payload, static function (string $line) use (
            &$fullContent,
            &$fullReasoning,
            &$promptTokens,
            &$completionTokens,
            $onContent,
            $onReasoning
        ): void {
            $trimmed = trim($line);
            if ($trimmed === '' || !str_starts_with($trimmed, 'data:')) {
                return;
            }

            $dataStr = trim(substr($trimmed, 5));
            if ($dataStr === '' || $dataStr === '[DONE]') {
                return;
            }

            $chunk = json_decode($dataStr, true);
            if (!is_array($chunk)) {
                return;
            }
            if (isset($chunk['error']['message'])) {
                throw new RuntimeException((string) $chunk['error']['message']);
            }

            $parts = $chunk['candidates'][0]['content']['parts'] ?? [];
            if (is_array($parts)) {
                foreach ($parts as $part) {
                    if (!is_array($part) || !isset($part['text'])) {
                        continue;
                    }
                    $text = (string) $part['text'];
                    if (!empty($part['thought'])) {
                        $fullReasoning .= $text;
                        $onReasoning($text);
                    } else {
                        $fullContent .= $text;
                        $onContent($text);
                    }
                }
            }

            if (isset($chunk['usageMetadata']) && is_array($chunk['usageMetadata'])) {
                if (isset($chunk['usageMetadata']['promptTokenCount'])) {
                    $promptTokens = (int) $chunk['usageMetadata']['promptTokenCount'];
                }
                if (isset($chunk['usageMetadata']['candidatesTokenCount'])) {
                    $completionTokens = (int) $chunk['usageMetadata']['candidatesTokenCount'];
                }
            }
        }, $onHeartbeat);

        return [
            'content' => $fullContent,
            'reasoning' => $fullReasoning,
            'prompt_tokens' => $promptTokens,
            'completion_tokens' => $completionTokens,
        ];
    }

    /**
     * @param string[] $headers
     * @param array<string, mixed> $payload
     * @param callable(string): void $onLine
     * @param ?callable(): void $onHeartbeat
     */
    private static function executeStreamingPost(
        string $url,
        array $headers,
        array $payload,
        callable $onLine,
        ?callable $onHeartbeat = null
    ): void {
        $ch = curl_init($url);
        if ($ch === false) {
            throw new RuntimeException('Unable to initialize cURL request.');
        }

        $timeout = max(30, Setting::getInt('request_timeout_sec', 300));
        $encoded = json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encoded === false) {
            throw new RuntimeException('Failed to serialize AI request payload.');
        }

        $lineBuffer = '';
        $errorBody = '';
        $httpCode = 0;
        $lastHeartbeat = microtime(true);

        $opts = [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => $encoded,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => false,
            CURLOPT_CONNECTTIMEOUT => 15,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_LOW_SPEED_LIMIT => 1,
            CURLOPT_LOW_SPEED_TIME => 90,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_NOPROGRESS => false,
            CURLOPT_PROGRESSFUNCTION => static function () use (&$lastHeartbeat, $onHeartbeat): int {
                if ($onHeartbeat !== null && (microtime(true) - $lastHeartbeat) >= 5.0) {
                    $lastHeartbeat = microtime(true);
                    $onHeartbeat();
                }
                return 0;
            },
            CURLOPT_HEADERFUNCTION => static function ($curl, string $headerLine) use (&$httpCode): int {
                if (preg_match('#^HTTP/\S+\s+(\d{3})#i', $headerLine, $m)) {
                    $httpCode = (int) $m[1];
                }
                return strlen($headerLine);
            },
            CURLOPT_WRITEFUNCTION => static function ($curl, string $data) use (&$lineBuffer, &$errorBody, &$httpCode, $onLine): int {
                if ($httpCode >= 400) {
                    $errorBody .= $data;
                    return strlen($data);
                }

                $lineBuffer .= $data;
                while (($pos = strpos($lineBuffer, "\n")) !== false) {
                    $line = substr($lineBuffer, 0, $pos);
                    $lineBuffer = substr($lineBuffer, $pos + 1);
                    $onLine($line);
                }

                return strlen($data);
            },
        ];

        if (self::shouldPreferIpv4($url)) {
            $opts[CURLOPT_IPRESOLVE] = CURL_IPRESOLVE_V4;
        }

        curl_setopt_array($ch, $opts);

        $ok = curl_exec($ch);
        $curlErr = curl_error($ch);
        $finalCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($ok === false) {
            throw new RuntimeException('Stream request failed: ' . $curlErr);
        }

        if ($finalCode >= 400) {
            throw new RuntimeException(sprintf('Upstream API returned HTTP %d: %s', $finalCode, self::extractErrorMessage($errorBody)));
        }

        if (trim($lineBuffer) !== '') {
            $onLine($lineBuffer);
        }
    }

    private static function shouldPreferIpv4(string $url): bool
    {
        $host = (string) (parse_url($url, PHP_URL_HOST) ?? '');
        if ($host === '' || str_contains($host, ':')) {
            return false;
        }
        return true;
    }

    private static function extractErrorMessage(string $rawBody): string
    {
        $trimmed = trim($rawBody);
        if ($trimmed === '') {
            return 'Empty error response.';
        }

        $decoded = json_decode($trimmed, true);
        if (is_array($decoded)) {
            if (isset($decoded['error']['message'])) {
                return (string) $decoded['error']['message'];
            }
            if (isset($decoded[0]['error']['message'])) {
                return (string) $decoded[0]['error']['message'];
            }
            if (isset($decoded['message'])) {
                return (string) $decoded['message'];
            }
        }

        return mb_substr($trimmed, 0, 500);
    }

    /**
     * Splits inline <think>...</think> tags during streaming into separate reasoning and content callbacks.
     *
     * @param callable(string): void $onContent
     * @param callable(string): void $onReasoning
     */
    private static function routeTextWithThinkTags(
        string $chunk,
        bool &$inThinkTag,
        string &$remainder,
        string &$fullContent,
        string &$fullReasoning,
        callable $onContent,
        callable $onReasoning
    ): void {
        $text = $remainder . $chunk;
        $remainder = '';

        while ($text !== '') {
            if (!$inThinkTag) {
                $openPos = strpos($text, '<think>');
                if ($openPos === false) {
                    // Hold back a potential partial '<think>' prefix at the tail of the chunk.
                    $partial = self::trailingPartialMatch($text, '<think>');
                    $emit = $partial > 0 ? substr($text, 0, -$partial) : $text;
                    $remainder = $partial > 0 ? substr($text, -$partial) : '';
                    if ($emit !== '') {
                        $fullContent .= $emit;
                        $onContent($emit);
                    }
                    return;
                }

                $before = substr($text, 0, $openPos);
                if ($before !== '') {
                    $fullContent .= $before;
                    $onContent($before);
                }
                $inThinkTag = true;
                $text = substr($text, $openPos + 7);
            } else {
                $closePos = strpos($text, '</think>');
                if ($closePos === false) {
                    $partial = self::trailingPartialMatch($text, '</think>');
                    $emit = $partial > 0 ? substr($text, 0, -$partial) : $text;
                    $remainder = $partial > 0 ? substr($text, -$partial) : '';
                    if ($emit !== '') {
                        $fullReasoning .= $emit;
                        $onReasoning($emit);
                    }
                    return;
                }

                $inside = substr($text, 0, $closePos);
                if ($inside !== '') {
                    $fullReasoning .= $inside;
                    $onReasoning($inside);
                }
                $inThinkTag = false;
                $text = substr($text, $closePos + 8);
            }
        }
    }

    /**
     * @param callable(string): void $onContent
     * @param callable(string): void $onReasoning
     */
    private static function flushThinkRemainder(
        bool $inThinkTag,
        string &$remainder,
        string &$fullContent,
        string &$fullReasoning,
        callable $onContent,
        callable $onReasoning
    ): void {
        if ($remainder === '') {
            return;
        }
        if ($inThinkTag) {
            $fullReasoning .= $remainder;
            $onReasoning($remainder);
        } else {
            $fullContent .= $remainder;
            $onContent($remainder);
        }
        $remainder = '';
    }

    private static function trailingPartialMatch(string $text, string $needle): int
    {
        $max = min(strlen($text), strlen($needle) - 1);
        for ($len = $max; $len >= 1; $len--) {
            if (substr($text, -$len) === substr($needle, 0, $len)) {
                return $len;
            }
        }
        return 0;
    }

    private static function normalizeOpenAiBaseUrl(string $baseUrl): string
    {
        $clean = rtrim(trim($baseUrl), '/');
        $clean = (string) preg_replace('#/(?:chat/completions|completions|models)$#i', '', $clean);
        $clean = rtrim($clean, '/');
        if ($clean === '') {
            $clean = 'http://127.0.0.1:8080';
        }
        if (str_ends_with($clean, '/v1')) {
            return $clean;
        }
        return $clean . '/v1';
    }

    private static function normalizeOllamaBaseUrl(string $baseUrl): string
    {
        $clean = rtrim(trim($baseUrl), '/');
        $clean = (string) preg_replace('#/api/(?:chat|generate|tags)$#i', '', $clean);
        $clean = rtrim($clean, '/');
        return $clean === '' ? 'http://127.0.0.1:11434' : $clean;
    }

    /** @return string[] */
    private static function parseExtraHeaders(string $json): array
    {
        $trimmed = trim($json);
        if ($trimmed === '') {
            return [];
        }
        $decoded = json_decode($trimmed, true);
        if (!is_array($decoded)) {
            return [];
        }

        $headers = [];
        foreach ($decoded as $k => $v) {
            if (is_string($k) && is_scalar($v)) {
                $headers[] = trim($k) . ': ' . trim((string) $v);
            }
        }
        return $headers;
    }

    /**
     * @param array<string, mixed> $base
     * @return array<string, mixed>
     */
    private static function mergeExtraBody(array $base, string $json): array
    {
        $trimmed = trim($json);
        if ($trimmed === '') {
            return $base;
        }
        $decoded = json_decode($trimmed, true);
        if (!is_array($decoded)) {
            return $base;
        }

        return array_replace_recursive($base, $decoded);
    }
}