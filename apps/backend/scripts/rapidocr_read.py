import sys

from rapidocr_onnxruntime import RapidOCR

engine = RapidOCR()
pages = []
for image_path in sys.argv[1:]:
    result, _elapsed = engine(image_path)
    lines = [item[1] for item in result] if result else []
    pages.append("\n".join(lines))
sys.stdout.write("\n\n".join(pages))
