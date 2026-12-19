-- database/schema.sqlite.sql
-- My Code Desk - Initial SQLite database schema

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS `users` (
    `id` INTEGER PRIMARY KEY AUTOINCREMENT,
    `username` TEXT NOT NULL UNIQUE,
    `email` TEXT DEFAULT NULL UNIQUE,
    `password_hash` TEXT NOT NULL,
    `role` TEXT NOT NULL DEFAULT 'admin' CHECK (`role` IN ('admin', 'user')),
    `is_active` INTEGER NOT NULL DEFAULT 1,
    `last_login_at` TEXT DEFAULT NULL,
    `created_at` TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `settings` (
    `setting_key` TEXT NOT NULL PRIMARY KEY,
    `setting_value` TEXT DEFAULT NULL,
    `updated_at` TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS `providers` (
    `id` INTEGER PRIMARY KEY AUTOINCREMENT,
    `name` TEXT NOT NULL,
    `protocol` TEXT NOT NULL DEFAULT 'openai-mlx' CHECK (`protocol` IN ('ollama', 'openai-mlx', 'gemini')),
    `server_flavor` TEXT NOT NULL DEFAULT 'mlx-lm',
    `base_url` TEXT NOT NULL,
    `model_name` TEXT NOT NULL,
    `api_key_encrypted` TEXT DEFAULT NULL,
    `routing_mode` TEXT NOT NULL DEFAULT 'proxy' CHECK (`routing_mode` IN ('proxy', 'direct')),
    `is_local` INTEGER NOT NULL DEFAULT 1,
    `supports_vision` INTEGER NOT NULL DEFAULT 0,
    `supports_reasoning` INTEGER NOT NULL DEFAULT 0,
    `reasoning_param` TEXT NOT NULL DEFAULT 'none' CHECK (`reasoning_param` IN ('none', 'openai_effort', 'ollama_think', 'gemini_budget')),
    `default_reasoning_level` TEXT NOT NULL DEFAULT 'medium',
    `default_temperature` REAL NOT NULL DEFAULT 0.20,
    `default_top_p` REAL NOT NULL DEFAULT 0.95,
    `context_window` INTEGER NOT NULL DEFAULT 8192,
    `max_output_tokens` INTEGER NOT NULL DEFAULT 4096,
    `model_weights_gb` REAL NOT NULL DEFAULT 0.00,
    `kv_mb_per_1k_ctx` REAL NOT NULL DEFAULT 0.00,
    `compute_overhead_gb` REAL NOT NULL DEFAULT 1.00,
    `keep_alive` TEXT NOT NULL DEFAULT '10m',
    `default_system_instruction` TEXT DEFAULT NULL,
    `extra_headers_json` TEXT DEFAULT NULL,
    `extra_body_json` TEXT DEFAULT NULL,
    `is_default` INTEGER NOT NULL DEFAULT 0,
    `is_active` INTEGER NOT NULL DEFAULT 1,
    `created_at` TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS `idx_providers_active` ON `providers` (`is_active`, `is_default`);

CREATE TABLE IF NOT EXISTS `conversations` (
    `id` INTEGER PRIMARY KEY AUTOINCREMENT,
    `user_id` INTEGER NOT NULL,
    `provider_id` INTEGER DEFAULT NULL,
    `title` TEXT NOT NULL DEFAULT 'New Conversation',
    `system_instruction` TEXT DEFAULT NULL,
    `reasoning_level` TEXT NOT NULL DEFAULT 'medium',
    `temperature` REAL NOT NULL DEFAULT 0.20,
    `top_p` REAL NOT NULL DEFAULT 0.95,
    `max_output_tokens` INTEGER DEFAULT NULL,
    `context_window_override` INTEGER DEFAULT NULL,
    `total_prompt_tokens` INTEGER NOT NULL DEFAULT 0,
    `total_completion_tokens` INTEGER NOT NULL DEFAULT 0,
    `last_real_prompt_tokens` INTEGER DEFAULT NULL,
    `created_at` TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
    FOREIGN KEY (`provider_id`) REFERENCES `providers` (`id`) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS `idx_conversations_user_updated` ON `conversations` (`user_id`, `updated_at`);
CREATE INDEX IF NOT EXISTS `idx_conversations_provider` ON `conversations` (`provider_id`);

CREATE TABLE IF NOT EXISTS `messages` (
    `id` INTEGER PRIMARY KEY AUTOINCREMENT,
    `conversation_id` INTEGER NOT NULL,
    `role` TEXT NOT NULL CHECK (`role` IN ('user', 'assistant', 'system')),
    `content` TEXT NOT NULL,
    `reasoning_content` TEXT DEFAULT NULL,
    `provider_id` INTEGER DEFAULT NULL,
    `model_name_snapshot` TEXT DEFAULT NULL,
    `estimated_tokens` INTEGER NOT NULL DEFAULT 0,
    `real_prompt_tokens` INTEGER DEFAULT NULL,
    `real_completion_tokens` INTEGER DEFAULT NULL,
    `generation_ms` INTEGER DEFAULT NULL,
    `created_at` TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`) ON DELETE CASCADE,
    FOREIGN KEY (`provider_id`) REFERENCES `providers` (`id`) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS `idx_messages_conversation_created` ON `messages` (`conversation_id`, `created_at`);
CREATE INDEX IF NOT EXISTS `idx_messages_provider` ON `messages` (`provider_id`);

CREATE TABLE IF NOT EXISTS `attachments` (
    `id` INTEGER PRIMARY KEY AUTOINCREMENT,
    `conversation_id` INTEGER NOT NULL,
    `message_id` INTEGER DEFAULT NULL,
    `user_id` INTEGER NOT NULL,
    `original_name` TEXT NOT NULL,
    `stored_name` TEXT NOT NULL,
    `mime_type` TEXT NOT NULL,
    `extension` TEXT NOT NULL,
    `file_kind` TEXT NOT NULL DEFAULT 'code' CHECK (`file_kind` IN ('code', 'image', 'text')),
    `file_size` INTEGER NOT NULL DEFAULT 0,
    `estimated_tokens` INTEGER NOT NULL DEFAULT 0,
    `storage_path` TEXT NOT NULL,
    `sha256_hash` TEXT DEFAULT NULL,
    `created_at` TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`) ON DELETE CASCADE,
    FOREIGN KEY (`message_id`) REFERENCES `messages` (`id`) ON DELETE CASCADE,
    FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS `idx_attachments_conversation` ON `attachments` (`conversation_id`, `message_id`);
CREATE INDEX IF NOT EXISTS `idx_attachments_user` ON `attachments` (`user_id`);

-- Auto-update triggers guarded against recursion
CREATE TRIGGER IF NOT EXISTS `trg_users_updated_at`
AFTER UPDATE ON `users`
FOR EACH ROW
WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
    UPDATE `users` SET `updated_at` = CURRENT_TIMESTAMP WHERE `id` = NEW.`id`;
END;

CREATE TRIGGER IF NOT EXISTS `trg_settings_updated_at`
AFTER UPDATE ON `settings`
FOR EACH ROW
WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
    UPDATE `settings` SET `updated_at` = CURRENT_TIMESTAMP WHERE `setting_key` = NEW.`setting_key`;
END;

CREATE TRIGGER IF NOT EXISTS `trg_providers_updated_at`
AFTER UPDATE ON `providers`
FOR EACH ROW
WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
    UPDATE `providers` SET `updated_at` = CURRENT_TIMESTAMP WHERE `id` = NEW.`id`;
END;

CREATE TRIGGER IF NOT EXISTS `trg_conversations_updated_at`
AFTER UPDATE ON `conversations`
FOR EACH ROW
WHEN NEW.`updated_at` = OLD.`updated_at`
BEGIN
    UPDATE `conversations` SET `updated_at` = CURRENT_TIMESTAMP WHERE `id` = NEW.`id`;
END;

-- Default application settings (idempotent); RAM values are intentionally left empty until configured in Admin
INSERT OR IGNORE INTO `settings` (`setting_key`, `setting_value`) VALUES
    ('app_name', 'My Code Desk'),
    ('app_version', '0.1.0'),
    ('schema_version', '1'),
    ('github_repo', 'OskarCosimo/My-Code-Desk'),
    ('github_token_encrypted', ''),
    ('machine_total_ram_gb', ''),
    ('machine_os_reserved_gb', ''),
    ('default_system_instruction', 'You are a senior software engineer assisting with coding, debugging, and refactoring. Respond clearly and provide complete, well-formatted code blocks.'),
    ('max_upload_size_mb', '10'),
    ('request_timeout_sec', '300');
