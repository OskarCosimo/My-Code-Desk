# My Code Desk

> Experimental web-based AI orchestrator and coding desk designed for developers working with PHP, Java, JavaScript, TypeScript, CSS, SQL, and more. Connect local models (`mlx-lm.server`, `mlx-vlm.server`, `ollama`, `LM Studio`) and cloud APIs (`Google Gemini`) side-by-side with real-time token tracking, VRAM budget monitoring, and multi-file code attachments.

![Version](https://img.shields.io/badge/version-0.1.0--alpha-blue.svg)
![PHP](https://img.shields.io/badge/php-%3E%3D8.1-8892BF.svg)
![License](https://img.shields.io/badge/license-MIT-green.svg)

---

## Features

- **Hybrid Model Routing:** Connect local LLM/VLM servers (`mlx-lm.server`, `mlx-vlm.server`, `ollama`) over LAN via PHP proxy or browser-direct, and seamlessly switch to cloud APIs (`Google Gemini`) within the same conversation without losing context.
- **Dynamic Token & Memory Monitor:** Live token estimation for system instructions, conversation history, attachments, and draft prompts. For local machines (e.g. Apple Silicon unified memory), the desk calculates model weight footprint plus active KV cache growth to warn before hitting RAM/swap limits.
- **Robust Code Streaming:** Resilient Markdown parser built to handle long files and open fences without layout breakage. Features language badges, line counters, and one-click **Copy** / **Download** actions with correct file extensions.
- **Vision & Multi-File Attachments:** Upload source code files (`.php`, `.java`, `.js`, `.ts`, `.css`, `.sql`, etc.) or drag-and-drop screenshots/images directly into the workspace.
- **Dual Database Engine:** Choose between **SQLite** (zero-config, single-file setup inside protected storage) or **MySQL / MariaDB** (for multi-user environments).
- **Web Installer & Built-in Updater:** Guided setup wizard (`install.php`) with requirement checks, plus automated GitHub release updater that pulls latest release ZIPs while preserving configuration, database, and user uploads.

---

## Requirements

- **PHP 8.1+**
- **Extensions:**
  - `pdo_sqlite` (for SQLite setup) or `pdo_mysql` (for MySQL/MariaDB setup)
  - `curl` (for streaming AI calls and GitHub updates)
  - `openssl` (for AES-256-GCM secret encryption)
  - `mbstring`
  - `zip` (ZipArchive, required for automated GitHub updates)
- **Web Server:** Apache with `mod_rewrite` enabled (default `.htaccess` included) or Nginx.

---

## Quick Start / Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/your-username/my-code-desk.git
   cd my-code-desk
   ```

2. **Set permissions:**
   Ensure the following directories are writable by your web server:
   ```bash
   chmod 755 config storage uploads
   ```

3. **Run the Setup Wizard:**
   Open your browser and navigate to:
   ```
   http://localhost/my-code-desk/install.php
   # or https://your-subdomain.com/install.php
   ```
   - Select your preferred database engine (**SQLite** or **MySQL**).
   - Create the administrator account.
   - Enter your GitHub repository (`owner/repo`) if you plan to use automated updates.

4. **Sign In & Configure:**
   - Log in at `/login`.
   - Head to **Admin** to enter your machine's total RAM and OS reserve (for VRAM tracking).
   - Add your local server profiles (`MLX`, `Ollama`) or your Google AI Studio Gemini API key.

---

## Local AI Setup Examples

### MLX-LM / MLX-VLM (Apple Silicon)
Start your local MLX OpenAI-compatible server:
```bash
# Text-only coding models
python -m mlx_lm.server --model path/to/model --port 8080

# Vision-capable models
python -m mlx_vlm.server --model path/to/vlm-model --port 8080
```
In **Admin → Add Model Profile**:
- Preset: `MLX-LM Server` or `MLX-VLM Server`
- Base URL: `http://127.0.0.1:8080` (or your LAN IP)
- Routing: `Server Proxy (PHP LAN)`

### Ollama
```bash
ollama run gemma3:12b
```
In **Admin → Add Model Profile**:
- Preset: `Ollama Local`
- Base URL: `http://127.0.0.1:11434`
- Click **Test Connection & Fetch Models** to populate available tags.

---

## Security

- Sensitive credentials (API keys, GitHub tokens) are encrypted at rest using `AES-256-GCM`.
- Direct web access to `config/`, `storage/`, `database/`, and `uploads/` is blocked via `.htaccess`. Script execution inside uploads is denied.
- ModSecurity / WAF friendly: REST actions support POST-tunneling with Base64 URL transmission to prevent false-positive RFI/method enforcement blocks.

---

## License

Open source under the [MIT License](LICENSE).