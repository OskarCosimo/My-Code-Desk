-- database/schema.sql
-- My Code Desk - Initial MySQL/MariaDB database schema

SET NAMES utf8mb4;
SET time_zone = '+00:00';
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `users` (
    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(64) NOT NULL,
    `email` VARCHAR(191) DEFAULT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `role` ENUM('admin', 'user') NOT NULL DEFAULT 'admin',
    `is_active` TINYINT(1) NOT NULL DEFAULT 1,
    `last_login_at` DATETIME DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    UNIQUE KEY `uq_users_username` (`username`),
    UNIQUE KEY `uq_users_email` (`email`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `settings` (
    `setting_key` VARCHAR(100) NOT NULL,
    `setting_value` TEXT DEFAULT NULL,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `providers` (
    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(120) NOT NULL,
    `protocol` ENUM('ollama', 'openai-mlx', 'gemini') NOT NULL DEFAULT 'openai-mlx',
    `server_flavor` VARCHAR(40) NOT NULL DEFAULT 'mlx-lm',
    `base_url` VARCHAR(255) NOT NULL,
    `model_name` VARCHAR(180) NOT NULL,
    `api_key_encrypted` TEXT DEFAULT NULL,
    `routing_mode` ENUM('proxy', 'direct') NOT NULL DEFAULT 'proxy',
    `is_local` TINYINT(1) NOT NULL DEFAULT 1,
    `supports_vision` TINYINT(1) NOT NULL DEFAULT 0,
    `supports_reasoning` TINYINT(1) NOT NULL DEFAULT 0,
    `reasoning_param` ENUM('none', 'openai_effort', 'ollama_think', 'gemini_budget') NOT NULL DEFAULT 'none',
    `default_reasoning_level` VARCHAR(20) NOT NULL DEFAULT 'medium',
    `default_temperature` DECIMAL(3,2) NOT NULL DEFAULT 0.20,
    `default_top_p` DECIMAL(3,2) NOT NULL DEFAULT 0.95,
    `context_window` INT UNSIGNED NOT NULL DEFAULT 8192,
    `max_output_tokens` INT UNSIGNED NOT NULL DEFAULT 4096,
    `model_weights_gb` DECIMAL(6,2) NOT NULL DEFAULT 0.00,
    `kv_mb_per_1k_ctx` DECIMAL(8,2) NOT NULL DEFAULT 0.00,
    `compute_overhead_gb` DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    `keep_alive` VARCHAR(20) NOT NULL DEFAULT '10m',
    `default_system_instruction` LONGTEXT DEFAULT NULL,
    `extra_headers_json` TEXT DEFAULT NULL,
    `extra_body_json` TEXT DEFAULT NULL,
    `is_default` TINYINT(1) NOT NULL DEFAULT 0,
    `is_active` TINYINT(1) NOT NULL DEFAULT 1,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_providers_active` (`is_active`, `is_default`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `conversations` (
    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `user_id` INT UNSIGNED NOT NULL,
    `provider_id` INT UNSIGNED DEFAULT NULL,
    `title` VARCHAR(200) NOT NULL DEFAULT 'New Conversation',
    `system_instruction` LONGTEXT DEFAULT NULL,
    `reasoning_level` VARCHAR(20) NOT NULL DEFAULT 'medium',
    `temperature` DECIMAL(3,2) NOT NULL DEFAULT 0.20,
    `top_p` DECIMAL(3,2) NOT NULL DEFAULT 0.95,
    `max_output_tokens` INT UNSIGNED DEFAULT NULL,
    `context_window_override` INT UNSIGNED DEFAULT NULL,
    `total_prompt_tokens` INT UNSIGNED NOT NULL DEFAULT 0,
    `total_completion_tokens` INT UNSIGNED NOT NULL DEFAULT 0,
    `last_real_prompt_tokens` INT UNSIGNED DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_conversations_user_updated` (`user_id`, `updated_at`),
    KEY `idx_conversations_provider` (`provider_id`),
    CONSTRAINT `fk_conversations_user`
        FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
        ON DELETE CASCADE,
    CONSTRAINT `fk_conversations_provider`
        FOREIGN KEY (`provider_id`) REFERENCES `providers` (`id`)
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `messages` (
    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `conversation_id` INT UNSIGNED NOT NULL,
    `role` ENUM('user', 'assistant', 'system') NOT NULL,
    `content` LONGTEXT NOT NULL,
    `reasoning_content` LONGTEXT DEFAULT NULL,
    `provider_id` INT UNSIGNED DEFAULT NULL,
    `model_name_snapshot` VARCHAR(180) DEFAULT NULL,
    `estimated_tokens` INT UNSIGNED NOT NULL DEFAULT 0,
    `real_prompt_tokens` INT UNSIGNED DEFAULT NULL,
    `real_completion_tokens` INT UNSIGNED DEFAULT NULL,
    `generation_ms` INT UNSIGNED DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_messages_conversation_created` (`conversation_id`, `created_at`),
    KEY `idx_messages_provider` (`provider_id`),
    CONSTRAINT `fk_messages_conversation`
        FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`)
        ON DELETE CASCADE,
    CONSTRAINT `fk_messages_provider`
        FOREIGN KEY (`provider_id`) REFERENCES `providers` (`id`)
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `attachments` (
    `id` INT UNSIGNED NOT NULL AUTO_INCREMENT,
    `conversation_id` INT UNSIGNED NOT NULL,
    `message_id` INT UNSIGNED DEFAULT NULL,
    `user_id` INT UNSIGNED NOT NULL,
    `original_name` VARCHAR(255) NOT NULL,
    `stored_name` VARCHAR(120) NOT NULL,
    `mime_type` VARCHAR(120) NOT NULL,
    `extension` VARCHAR(20) NOT NULL,
    `file_kind` ENUM('code', 'image', 'text') NOT NULL DEFAULT 'code',
    `file_size` INT UNSIGNED NOT NULL DEFAULT 0,
    `estimated_tokens` INT UNSIGNED NOT NULL DEFAULT 0,
    `storage_path` VARCHAR(255) NOT NULL,
    `sha256_hash` CHAR(64) DEFAULT NULL,
    `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (`id`),
    KEY `idx_attachments_conversation` (`conversation_id`, `message_id`),
    KEY `idx_attachments_user` (`user_id`),
    CONSTRAINT `fk_attachments_conversation`
        FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`)
        ON DELETE CASCADE,
    CONSTRAINT `fk_attachments_message`
        FOREIGN KEY (`message_id`) REFERENCES `messages` (`id`)
        ON DELETE CASCADE,
    CONSTRAINT `fk_attachments_user`
        FOREIGN KEY (`user_id`) REFERENCES `users` (`id`)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Default application settings (idempotent); RAM values are intentionally left empty until configured in Admin
INSERT INTO `settings` (`setting_key`, `setting_value`) VALUES
    ('app_name', 'My Code Desk'),
    ('app_version', '0.1.0'),
    ('schema_version', '1'),
    ('github_repo', 'OskarCosimo/My-Code-Desk'),
    ('github_token_encrypted', ''),
    ('machine_total_ram_gb', ''),
    ('machine_os_reserved_gb', ''),
    ('default_system_instruction', 'You are a senior software engineer assisting with coding, debugging, and refactoring. Respond clearly and provide complete, well-formatted code blocks.'),
    ('max_upload_size_mb', '10'),
    ('request_timeout_sec', '300')
ON DUPLICATE KEY UPDATE `setting_key` = VALUES(`setting_key`);

SET FOREIGN_KEY_CHECKS = 1;
