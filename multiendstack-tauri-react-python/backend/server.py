"""Thin entrypoint for dev and packaged startup."""
from app.config import PERMISSION_ROWS
from app.db import migrate_pc, save_state, seed
from app.errors import ApiError, invalid, now, text
from app.security import matches, password_hash
from app.server import main
from app.service import actor_for, pc_user_fields, validate_menu, validate_user

if __name__ == '__main__':
    main()