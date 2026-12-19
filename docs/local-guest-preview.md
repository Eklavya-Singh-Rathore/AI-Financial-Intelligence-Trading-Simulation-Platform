# Local guest preview

The Next.js development server on localhost can route guest requests to a separate copy of the FinIntel API on port 8001. The guest API starts with an in-memory PostgreSQL database on port 55442. It reads stored market bars from the hosted API to seed the preview, using the existing backend API key from the root `.env`. When the hosted market snapshot is unavailable, the guest API loads a subset of the catalog directly from Yahoo Finance. It never connects to the production database for writes.

Each guest tab opens a new workspace on document load. Refreshing, closing the page or leaving guest mode closes the previous session. Inactive sessions expire, and stopping the in-memory database removes all remaining local activity.

Signed-in localhost sessions can use the same market snapshot when the hosted API is unavailable. With `ENABLE_LOCAL_WORKSPACE=true`, watchlists, agent runs, chats, and Insights use the account API on port 8002. That process verifies Supabase sign-in and reads or saves the user's own data in the database configured in the root `.env`.

## Start the local services on Windows

Run from the project root. The backend virtual environment and frontend dependencies are the same ones used for the rest of the project.

1. In one PowerShell terminal, start the guest database.

   ```powershell
   $guestPackages = Join-Path $env:TEMP 'finintel-guest-backend'
   npm.cmd install --prefix $guestPackages @electric-sql/pglite@0.6.3 @electric-sql/pglite-socket@0.3.4 @electric-sql/pglite-pgvector@0.1.3
   node.exe scripts/local_guest_database.mjs $guestPackages
   ```

2. In a second terminal, migrate the guest database and start its API. The migration URL points at the local guest database only.

   ```powershell
   Push-Location backend
   $env:DATABASE_URL = 'postgresql+asyncpg://postgres:postgres@127.0.0.1:55442/postgres?ssl=disable'
   .venv/Scripts/python.exe -m alembic upgrade head
   Pop-Location
   Remove-Item Env:DATABASE_URL
   backend/.venv/Scripts/python.exe scripts/local_guest_backend.py
   ```

3. To use saved data while Render is unavailable, start the account API in a third terminal from the project root.

   ```powershell
   backend/.venv/Scripts/python.exe scripts/local_workspace_backend.py
   ```

4. Run the Next.js preview with account access enabled.

   ```powershell
   Set-Location frontend
   $env:ENABLE_LOCAL_WORKSPACE = 'true'
   npm.cmd run dev -- --hostname 127.0.0.1 --port 3000
   ```

The seeded catalog is a subset of the deployed market. Agents and Chat use the configured LLM and embedding providers. Model startup can take longer while weights download.

For account sign-up, allow the matching callback in Supabase under **Authentication → URL Configuration → Redirect URLs**. Use `http://127.0.0.1:3000/login/confirm` or `http://localhost:3000/login/confirm`, depending on the address used in the browser.
