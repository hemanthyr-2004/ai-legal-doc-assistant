# api/urls.py

from django.urls import path
from .views import (
    DocumentListView, 
    ClauseGeneratorView, 
    DocumentProcessView,
    TranslatorView,
    SaveSignatureView,
    DownloadSignedView,
    DownloadSummaryPDFView,
    DownloadTranslatedPDFView,
    DocumentHistoryView,
   
)

urlpatterns = [
    # Original Features
    path('documents/', DocumentListView.as_view(), name='documents-list'),
    path('generate-clause/', ClauseGeneratorView.as_view(), name='generate-clause'),
    path('process-document/', DocumentProcessView.as_view(), name='process-document'),
    path('translate/', TranslatorView.as_view(), name='translate'),

    # Signature Features
    path('save-signature/', SaveSignatureView.as_view(), name='save-signature'),
    path('download-signed/<int:pk>/', DownloadSignedView.as_view(), name='download-signed'),

    # Summary Download Features
    path('download-summary/<int:pk>/', DownloadSummaryPDFView.as_view(), name='download-summary'),
    path('download-translated-pdf/', DownloadTranslatedPDFView.as_view(), name='download-translated-pdf'),

    # History & Search Features
    path('history/<int:pk>/', DocumentHistoryView.as_view(), name='document-history'),

]