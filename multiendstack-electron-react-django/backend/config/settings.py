"""Minimal Django settings for the admin API project shell."""
import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
_env_secret = os.environ.get('DJANGO_SECRET_KEY', '').strip()
if _env_secret:
    SECRET_KEY = _env_secret
elif os.environ.get('MULTIENDSTACK_APP_ENV', 'development').strip().lower() in ('production', 'staging'):
    raise RuntimeError('DJANGO_SECRET_KEY environment variable is required in production/staging')
else:
    SECRET_KEY = secrets.token_hex(32)
DEBUG = False
ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get('MULTIENDSTACK_ALLOWED_HOSTS', '127.0.0.1,localhost').split(',')
    if host.strip()
]
INSTALLED_APPS = ['apps.adminapi.apps.AdminApiConfig']
ROOT_URLCONF = 'config.urls'
MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.middleware.common.CommonMiddleware',
]
WSGI_APPLICATION = 'config.wsgi.application'
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'
USE_TZ = True
DATABASES = {'default': {'ENGINE': 'django.db.backends.dummy'}}
