# api/views.py
import io
from django.http import HttpResponse
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import letter
from reportlab.lib.utils import ImageReader
import base64
import textwrap
from django.core.files.storage import FileSystemStorage
from PyPDF2 import PdfReader
import traceback
import logging
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework import status, generics
from .models import Document, History
from .serializers import DocumentSerializer,HistorySerializer 
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from django.conf import settings
import os
from django.template.loader import render_to_string
from weasyprint import HTML, CSS
from django.templatetags.static import static 

# Import your ML functions
from ml_models.clause_generator import generate_clause
from ml_models.summarization import process_document_pipeline
from ml_models.summarization import translate_with_gemini
logger = logging.getLogger(__name__)

font_path = os.path.join(settings.BASE_DIR, 'static', 'fonts', 'NotoSansKannada-Regular.ttf')
print("--- FONT TEST ---")
print("Font path is:", font_path)
try:
    pdfmetrics.registerFont(TTFont('NotoSansKannada', font_path))
    print("Font registered successfully!")
except Exception as e:
    print("!!! FONT REGISTRATION FAILED:", e)

class DocumentListView(generics.ListAPIView):
    queryset = Document.objects.all().order_by('-uploaded_at')
    serializer_class = DocumentSerializer

#Document History 
class DocumentHistoryView(generics.ListAPIView):
    serializer_class = HistorySerializer

    def get_queryset(self):
        document_id = self.kwargs['pk']
        return History.objects.filter(document_id=document_id)

class ClauseGeneratorView(APIView):
    def post(self, request, *args, **kwargs):
        logger.info("ClauseGeneratorView received data: %s", request.data)
        contract_type = request.data.get('contract_type')
        clause_type = request.data.get('clause_type')
        details = request.data.get('details')

        if not contract_type or not details:
            return Response(
                {"error": "Missing required fields: contract_type and details are required."},
                status=status.HTTP_400_BAD_REQUEST
            )
        try:
            generated_text = generate_clause(contract_type, clause_type, details)
            if not generated_text:
                return Response({"error": "Generator returned an empty result."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            
            formatted_output = f"=== AI Generated Clause ===\n\n{generated_text}"
            return Response({"generated_clause": formatted_output}, status=status.HTTP_200_OK)
        except Exception as e:
            tb = traceback.format_exc()
            logger.error("Error in ClauseGeneratorView: %s\n%s", str(e), tb)
            return Response({"error": str(e), "traceback": tb}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

# in api/views.py

class DocumentProcessView(APIView):
    def post(self, request, *args, **kwargs):
        file_obj = request.FILES.get('file')
        if not file_obj:
            return Response({"error": "No file provided"}, status=status.HTTP_400_BAD_REQUEST)

        # 1. Read file content
        text_content = ""
        try:
            reader = PdfReader(file_obj)
            for page in reader.pages:
                text_content += page.extract_text() + "\n"
        except Exception as e:
            file_obj.seek(0)
            text_content = file_obj.read().decode('utf-8', errors='ignore')

        # 2. Save Document instance to the database
        document = Document.objects.create(
            owner=request.user if request.user.is_authenticated else None,
            original_filename=file_obj.name,
            content=text_content
        )

        # 3. Process the content
        result = process_document_pipeline(text_content) 

        if "error" in result:
            return Response(result, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        # 4. Save the results to the document object
        document.summary = result.get("summary")
        document.simplified_text = result.get("simplified")
        document.save()
        History.objects.create(document=document, action="Document Processed (Summarized & Simplified)") 

        # 5. Add the document's ID to the response
        result['document_id'] = document.id  
        
        return Response(result, status=status.HTTP_200_OK)

class SaveSignatureView(APIView):
    def post(self, request, *args, **kwargs):
        document_id = request.data.get('document_id')
        signature_data = request.data.get('signature')
        if not document_id or not signature_data:
            return Response({"error": "Missing document_id or signature"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            document = Document.objects.get(pk=document_id)
            document.signature = signature_data
            document.save()
            History.objects.create(document=document, action="Document Signed")
            return Response({"message": "Signature saved successfully!"}, status=status.HTTP_200_OK)
        except Document.DoesNotExist:
            return Response({"error": "Document not found"}, status=status.HTTP_404_NOT_FOUND)
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


# --- 2. REPLACE YOUR TranslatorView CLASS ---
# in api/views.py

# ... (keep all your other views and imports) ...

class TranslatorView(APIView):
    def post(self, request, *args, **kwargs):
        text = request.data.get('text')
        direction = (request.data.get('direction') or '').strip().lower()

        if not text or not direction:
            return Response({"error": "Missing 'text' or 'direction' field"}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            source_language = ""
            target_language = ""

            if direction in ('en_to_kn', 'en-kn', 'en2kn', 'en->kn'):
                source_language = "English"
                target_language = "Kannada"
            elif direction in ('kn_to_en', 'kn-en', 'kn2en', 'kn->en'):
                source_language = "Kannada"
                target_language = "English"
            else:
                return Response({"error": "Invalid direction"}, status=status.HTTP_400_BAD_REQUEST)

            # Create a more specific prompt for Gemini
            prompt = f"Translate the following {source_language} text into {target_language}. Do not add any extra explanations, just provide the direct translation.\n\n--- TEXT START ---\n{text}\n--- TEXT END ---"
            
            # Use the existing gemini_model from summarization.py
            # Make sure gemini_model is imported or accessible here.
            # Let's import it directly for clarity.
            from ml_models.summarization import gemini_model
            
            if not gemini_model:
                 return Response({"error": "Generative AI model is not configured."}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

            response = gemini_model.generate_content(prompt)
            translated_text = response.text

            return Response({"translated_text": translated_text}, status=status.HTTP_200_OK)
        except Exception as e:
            return Response({"error": str(e)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

class DownloadSignedView(APIView):
    def get(self, request, pk, *args, **kwargs):
        try:
            document = Document.objects.get(pk=pk)
        except Document.DoesNotExist:
            return HttpResponse("Document not found.", status=404)

        if not document.signature:
            return HttpResponse("Document is not signed.", status=400)

        buffer = io.BytesIO()
        p = canvas.Canvas(buffer, pagesize=letter)
        width, height = letter

        p.setFont("Helvetica-Bold", 16)
        p.drawString(40, height - 40, "Signed Document")
        p.setFont("Helvetica", 10)
        p.drawString(40, height - 55, f"Original Filename: {document.original_filename}")
        p.line(40, height - 65, width - 40, height - 65) # Horizontal line

        # --- 2. WRITE DOCUMENT CONTENT ---
        text = p.beginText(40, height - 90) # Start text lower
        text.setFont("Helvetica", 10)
        lines = []
        for line in document.content.split('\n'):
            lines.extend(textwrap.wrap(line, width=100))
        for line in lines:
            text.textLine(line)
        p.drawText(text)
        
        try:
            signature_data = document.signature.split(',')[1]
            signature_image = base64.b64decode(signature_data)
            signature_image_reader = ImageReader(io.BytesIO(signature_image))
            
            # Position signature block at the bottom
            p.drawString(40, 100, "Signed:")
            p.drawImage(signature_image_reader, x=40, y=110, width=150, height=75, mask='auto')
        except Exception as e:
            print(f"Error drawing signature: {e}")

        # --- 4. ADD A FOOTER WITH PAGE NUMBER ---
        p.setFont("Helvetica", 9)
        p.drawString(40, 20, "Page 1")

        # Finalize the PDF
        p.showPage()
        p.save()

        buffer.seek(0)
        
        response = HttpResponse(buffer, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="signed_{document.original_filename}"'
        return response

# in api/views.py

class DownloadSummaryPDFView(APIView):
    def get(self, request, pk, *args, **kwargs):
        try:
            document = Document.objects.get(pk=pk)
        except Document.DoesNotExist:
            return HttpResponse("Document not found.", status=404)

        if not document.summary or not document.simplified_text:
            return HttpResponse("Summary not available for this document.", status=400)

        # --- NEW WeasyPrint LOGIC ---
        # We will combine the summary and simplified text for the PDF
        full_text_for_pdf = f"SUMMARY:\n{document.summary}\n\nSIMPLIFIED TEXT:\n{document.simplified_text}"
        
        # Get the absolute URL for the font file (ensures it works with non-English characters too)
        font_url = request.build_absolute_uri(static('fonts/NotoSansKannada-Regular.ttf'))
        
        # Render the HTML template with our data
        html_string = render_to_string('pdf_template.html', {
            'translated_text': full_text_for_pdf, # We reuse the same template variable
            'font_url': font_url
        })
        
        # Generate the PDF
        html = HTML(string=html_string)
        pdf_file = html.write_pdf()
        
        # Create the HTTP response
        response = HttpResponse(pdf_file, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="summary_{document.original_filename}.pdf"'
        return response
# in api/views.py



# --- ADD THIS NEW VIEW AT THE END ---
# in api/views.py

# in api/views.py

# in api/views.py

class DownloadTranslatedPDFView(APIView):
    def post(self, request, *args, **kwargs):
        translated_text = request.data.get('text', '')
        
        if not translated_text:
            return HttpResponse("No text provided.", status=400)
        
        # --- FINAL FIX: Get the local file path to the font ---
        # settings.STATICFILES_DIRS[0] gets your 'static' folder path
        font_path = os.path.join(settings.STATICFILES_DIRS[0], 'fonts', 'NotoSansKannada-Regular.ttf')
        
        # Render the HTML template with our data
        html_string = render_to_string('pdf_template.html', {
            'translated_text': translated_text,
            'font_path': font_path  # Pass the local file path to the template
        })
        
        # Generate the PDF
        html = HTML(string=html_string)
        pdf_file = html.write_pdf()
        
        # Create the HTTP response
        response = HttpResponse(pdf_file, content_type='application/pdf')
        response['Content-Disposition'] = 'attachment; filename="translated_summary.pdf"'
        return response
    