"""Django views for operational health; /api is served by the runtime HTTP gateway."""
from django.http import JsonResponse


def health(_request):
    return JsonResponse({'status': 'UP'})