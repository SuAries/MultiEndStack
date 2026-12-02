"""Orchestrator entry: initialize Django, then run the native /api gateway."""
import os

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

import django

django.setup()

from apps.adminapi.runtime.config import PERMISSION_ROWS
from apps.adminapi.runtime.db import migrate_pc, save_state, seed
from apps.adminapi.runtime.errors import ApiError, invalid, now, text
from apps.adminapi.runtime.security import matches, password_hash
from apps.adminapi.runtime.server import main
from apps.adminapi.runtime.service import actor_for, pc_user_fields, validate_menu, validate_user

if __name__ == '__main__':
    main()