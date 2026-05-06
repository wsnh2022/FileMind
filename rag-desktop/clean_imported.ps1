# Fix: clear the backend/data/ → DB and re-import fresh through the dev backend during fresh start.
Remove-Item -Recurse -Force "D:\Library\Code_Env\Github\FILEMIND\rag-desktop\backend\data"