<?php
// app/Services/TokenVramService.php

declare(strict_types=1);

namespace App\Services;

use App\Models\Setting;

final class TokenVramService
{
    public static function estimateTextTokens(string $text, bool $isCode = false): int
    {
        $trimmed = trim($text);
        if ($trimmed === '') {
            return 0;
        }

        $length = mb_strlen($trimmed, 'UTF-8');
        if ($isCode) {
            // Source code generally packs more tokens per character due to symbols and identifiers.
            return max(1, (int) ceil($length / 3.2));
        }

        // Blend ratio when mixed markdown contains fenced code blocks.
        if (str_contains($trimmed, '```')) {
            return max(1, (int) ceil($length / 3.5));
        }

        return max(1, (int) ceil($length / 4.0));
    }

    public static function estimateImageTokens(int $fileSizeBytes): int
    {
        if ($fileSizeBytes <= 256 * 1024) {
            return 512;
        }
        if ($fileSizeBytes <= 1024 * 1024) {
            return 768;
        }

        return 1024;
    }

    /**
     * @param array<string, mixed> $provider
     * @return array<string, mixed>
     */
    public static function estimateVramUsage(
        array $provider,
        int $promptTokens,
        ?int $contextOverride = null,
        ?float $machineTotalRamGb = null,
        ?float $osReservedGb = null
    ): array {
        $totalRam = $machineTotalRamGb ?? Setting::getNullableFloat('machine_total_ram_gb');
        $osReserved = $osReservedGb ?? Setting::getNullableFloat('machine_os_reserved_gb');
        $ramConfigured = $totalRam !== null && $totalRam > 0.0;
        $usableRam = $ramConfigured ? max(0.5, $totalRam - max(0.0, $osReserved ?? 0.0)) : null;

        $contextWindow = $contextOverride !== null && $contextOverride > 0
            ? $contextOverride
            : (int) ($provider['context_window'] ?? 8192);

        $isLocal = !empty($provider['is_local']);
        $weightsGb = (float) ($provider['model_weights_gb'] ?? 0.0);
        $kvMbPer1k = (float) ($provider['kv_mb_per_1k_ctx'] ?? 0.0);
        $overheadGb = (float) ($provider['compute_overhead_gb'] ?? 1.0);

        $kvCurrentGb = ($promptTokens / 1000.0) * ($kvMbPer1k / 1024.0);
        $kvConfiguredMaxGb = ($contextWindow / 1000.0) * ($kvMbPer1k / 1024.0);

        $estimatedCurrentGb = $isLocal ? ($weightsGb + $kvCurrentGb + $overheadGb) : 0.0;
        $estimatedMaxWindowGb = $isLocal ? ($weightsGb + $kvConfiguredMaxGb + $overheadGb) : 0.0;

        $ctxPercent = $contextWindow > 0 ? round(($promptTokens / $contextWindow) * 100, 1) : 0.0;
        $vramPercent = ($isLocal && $usableRam !== null) ? round(($estimatedCurrentGb / $usableRam) * 100, 1) : 0.0;
        $vramMaxPercent = ($isLocal && $usableRam !== null) ? round(($estimatedMaxWindowGb / $usableRam) * 100, 1) : 0.0;

        $status = 'ok';
        if ($promptTokens > $contextWindow) {
            $status = 'critical';
        } elseif ($isLocal && $usableRam !== null) {
            if ($estimatedCurrentGb >= $usableRam * 0.95) {
                $status = 'critical';
            } elseif ($estimatedCurrentGb >= $usableRam * 0.80 || $ctxPercent >= 80.0) {
                $status = 'warning';
            }
        } elseif ($ctxPercent >= 80.0) {
            $status = 'warning';
        }

        return [
            'is_local' => $isLocal,
            'ram_configured' => $ramConfigured,
            'prompt_tokens' => $promptTokens,
            'context_window' => $contextWindow,
            'context_percent' => $ctxPercent,
            'machine_total_ram_gb' => $totalRam !== null ? round($totalRam, 2) : null,
            'machine_os_reserved_gb' => $osReserved !== null ? round($osReserved, 2) : null,
            'usable_ram_gb' => $usableRam !== null ? round($usableRam, 2) : null,
            'model_weights_gb' => round($weightsGb, 2),
            'kv_current_gb' => round($kvCurrentGb, 3),
            'kv_max_window_gb' => round($kvConfiguredMaxGb, 3),
            'compute_overhead_gb' => round($overheadGb, 2),
            'estimated_vram_gb' => round($estimatedCurrentGb, 2),
            'estimated_max_vram_gb' => round($estimatedMaxWindowGb, 2),
            'vram_percent' => $vramPercent,
            'vram_max_percent' => $vramMaxPercent,
            'status' => $status,
        ];
    }
}