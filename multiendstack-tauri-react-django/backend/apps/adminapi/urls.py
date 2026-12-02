from django.urls import path

from apps.adminapi import views

urlpatterns = [path('health/', views.health, name='health')]