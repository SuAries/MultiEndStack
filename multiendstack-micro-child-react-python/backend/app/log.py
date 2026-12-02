"""Compact console lines aligned with Vite / Java `[multiendstack]` output."""
from datetime import datetime


def _stamp():
    return datetime.now().strftime('%I:%M:%S %p').lstrip('0')


def info(message):
    print(f'{_stamp()} [multiendstack] {message}', flush=True)


def error(message):
    print(f'{_stamp()} [multiendstack] 错误 · {message}', flush=True)
