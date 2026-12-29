"""Store versioned reading periods and documentary BT4.3 maxima."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "costs_004_demand_periods"
down_revision = "notifications_008_consumed"
branch_labels = None
depends_on = None


def upgrade():
    """Add the independent reading-period registry without rewriting historic calculations."""
    op.create_table(
        "cost_demand_period",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("supply_id", sa.Uuid(), sa.ForeignKey("cost_supply.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("month", sa.String(7), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("data", JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("actor_ref", sa.String(200), nullable=False),
        sa.Column("retain_until", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("supply_id", "month", "revision"),
        sa.CheckConstraint("revision > 0", name="revision_positive"),
    )


def downgrade():
    """Drop the documentary registry. Financial snapshots retain their copied evidence."""
    op.drop_table("cost_demand_period")
