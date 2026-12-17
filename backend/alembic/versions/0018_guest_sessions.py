"""Track disposable guest identities and their expiry."""

from alembic import op

revision = "0018_guest_sessions"
down_revision = "0017_intraday_forecasts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS guest_sessions (
            owner_id uuid PRIMARY KEY,
            token_hash varchar(64) NOT NULL UNIQUE,
            expires_at timestamptz NOT NULL,
            cleanup_at timestamptz NOT NULL
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_guest_sessions_cleanup ON guest_sessions(cleanup_at)")
    op.execute("ALTER TABLE guest_sessions ENABLE ROW LEVEL SECURITY")


def downgrade() -> None:
    op.drop_table("guest_sessions")
