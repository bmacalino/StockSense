"""simplify scope: drop suppliers, lead times and stock entry

The Record page, the reorder plan, suppliers and the sales calendar were removed from the app,
so the columns that only they used go too. Accounts, items, sales and model runs are kept.

Revision ID: 5f37a2034e7d
Revises: 61686a3a9bdd
Create Date: 2026-11-22 13:42:07.127886

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = '5f37a2034e7d'
down_revision: Union[str, Sequence[str], None] = '61686a3a9bdd'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Batch mode rebuilds each table on SQLite; a dropped column's (unnamed) foreign key goes with it.
    # Only sales were ever used for training, so other transaction rows are removed before their type column.
    op.execute("DELETE FROM \"transaction\" WHERE type != 'sale'")
    with op.batch_alter_table('transaction', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_transaction_type'))
        batch_op.drop_column('stock_before')
        batch_op.drop_column('user_id')
        batch_op.drop_column('type')
        batch_op.drop_column('stock_after')
        batch_op.drop_column('note')

    with op.batch_alter_table('item', schema=None) as batch_op:
        batch_op.drop_column('supplier_id')
        batch_op.drop_column('lead_time_days')

    with op.batch_alter_table('supplier', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_supplier_name'))
    op.drop_table('supplier')


def downgrade() -> None:
    """Downgrade schema. Suppliers, lead times and non-sale transactions can't be restored, only their columns."""
    op.create_table('supplier',
    sa.Column('id', sa.INTEGER(), nullable=False),
    sa.Column('name', sa.VARCHAR(), nullable=False),
    sa.Column('lead_time_days', sa.FLOAT(), nullable=True),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('supplier', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_supplier_name'), ['name'], unique=1)

    with op.batch_alter_table('item', schema=None) as batch_op:
        batch_op.add_column(sa.Column('lead_time_days', sa.FLOAT(), nullable=True))
        batch_op.add_column(sa.Column('supplier_id', sa.INTEGER(), nullable=True))
        batch_op.create_foreign_key('fk_item_supplier_id_supplier', 'supplier', ['supplier_id'], ['id'], ondelete='SET NULL')

    with op.batch_alter_table('transaction', schema=None) as batch_op:
        batch_op.add_column(sa.Column('note', sa.VARCHAR(), nullable=False, server_default=''))
        batch_op.add_column(sa.Column('stock_after', sa.FLOAT(), nullable=True))
        batch_op.add_column(sa.Column('type', sa.VARCHAR(length=10), nullable=False, server_default='sale'))
        batch_op.add_column(sa.Column('user_id', sa.INTEGER(), nullable=True))
        batch_op.add_column(sa.Column('stock_before', sa.FLOAT(), nullable=True))
        batch_op.create_foreign_key('fk_transaction_user_id_user', 'user', ['user_id'], ['id'], ondelete='SET NULL')
        batch_op.create_index(batch_op.f('ix_transaction_type'), ['type'], unique=False)
