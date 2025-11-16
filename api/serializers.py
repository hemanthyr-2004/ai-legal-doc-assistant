from rest_framework import serializers
from .models import Document
from .models import Document, History

class DocumentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Document
        fields = ['id', 'owner', 'original_filename', 'uploaded_at', 'content']

#Document History 

class HistorySerializer(serializers.ModelSerializer):
    class Meta:
        model = History
        fields = ['action', 'timestamp']