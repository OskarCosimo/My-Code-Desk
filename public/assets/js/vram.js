// public/assets/js/vram.js

export function estimateTextTokens(text, isCode = false) {
    const trimmed = String(text || '').trim();
    if (!trimmed) {
        return 0;
    }

    if (isCode) {
        return Math.max(1, Math.ceil(trimmed.length / 3.2));
    }

    if (trimmed.includes('```')) {
        return Math.max(1, Math.ceil(trimmed.length / 3.5));
    }

    return Math.max(1, Math.ceil(trimmed.length / 4.0));
}

export function estimateVram({
    provider,
    settings,
    promptTokens,
    contextOverride = null,
}) {
    const rawTotal = settings?.machine_total_ram_gb;
    const rawReserved = settings?.machine_os_reserved_gb;
    const totalRam = rawTotal !== null && rawTotal !== undefined && rawTotal !== '' && Number(rawTotal) > 0
        ? Number(rawTotal)
        : null;
    const osReserved = rawReserved !== null && rawReserved !== undefined && rawReserved !== ''
        ? Math.max(0, Number(rawReserved))
        : null;
    const ramConfigured = totalRam !== null;
    const usableRam = ramConfigured ? Math.max(0.5, totalRam - (osReserved ?? 0)) : null;

    const contextWindow = contextOverride && Number(contextOverride) > 0
        ? Number(contextOverride)
        : Number(provider?.context_window ?? 8192);

    const isLocal = Boolean(provider?.is_local);
    const weightsGb = Number(provider?.model_weights_gb ?? 0);
    const kvMbPer1k = Number(provider?.kv_mb_per_1k_ctx ?? 0);
    const overheadGb = Number(provider?.compute_overhead_gb ?? 1.0);

    const kvCurrentGb = (promptTokens / 1000) * (kvMbPer1k / 1024);
    const kvMaxGb = (contextWindow / 1000) * (kvMbPer1k / 1024);

    const estimatedVramGb = isLocal ? weightsGb + kvCurrentGb + overheadGb : 0;
    const estimatedMaxVramGb = isLocal ? weightsGb + kvMaxGb + overheadGb : 0;

    const contextPercent = contextWindow > 0 ? Math.min(999, (promptTokens / contextWindow) * 100) : 0;
    const vramPercent = isLocal && usableRam !== null ? Math.min(999, (estimatedVramGb / usableRam) * 100) : 0;
    const vramMaxPercent = isLocal && usableRam !== null ? Math.min(999, (estimatedMaxVramGb / usableRam) * 100) : 0;

    let status = 'ok';
    let warning = '';

    if (promptTokens > contextWindow) {
        status = 'critical';
        warning = `Context exceeds configured window (${promptTokens.toLocaleString()} / ${contextWindow.toLocaleString()} tokens).`;
    } else if (isLocal && !ramConfigured) {
        warning = 'Machine RAM is not configured yet. Set it in Admin → Machine & Settings to enable VRAM limit checks.';
    } else if (isLocal && usableRam !== null) {
        if (estimatedVramGb >= usableRam * 0.95) {
            status = 'critical';
            warning = `Estimated memory (${estimatedVramGb.toFixed(1)} GB) exceeds safe RAM budget (${usableRam.toFixed(1)} GB). Risk of heavy swap / OOM.`;
        } else if (estimatedMaxVramGb > usableRam) {
            status = 'warning';
            warning = `Current prompt fits (${estimatedVramGb.toFixed(1)} GB), but full ${contextWindow.toLocaleString()} ctx could reach ${estimatedMaxVramGb.toFixed(1)} GB (> ${usableRam.toFixed(1)} GB).`;
        } else if (estimatedVramGb >= usableRam * 0.8 || contextPercent >= 80) {
            status = 'warning';
            warning = `Approaching memory/context limit (${Math.round(Math.max(vramPercent, contextPercent))}%).`;
        }
    } else if (contextPercent >= 80) {
        status = 'warning';
        warning = `Context window is ${Math.round(contextPercent)}% full.`;
    }

    return {
        isLocal,
        ramConfigured,
        promptTokens,
        contextWindow,
        contextPercent,
        totalRam,
        osReserved,
        usableRam,
        weightsGb,
        kvCurrentGb,
        kvMaxGb,
        overheadGb,
        estimatedVramGb,
        estimatedMaxVramGb,
        vramPercent,
        vramMaxPercent,
        status,
        warning,
    };
}