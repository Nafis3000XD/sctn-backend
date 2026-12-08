import multer, { FileFilterCallback } from 'multer';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'node:crypto';
import { Request } from 'express';

export const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const fileExtensions: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

interface UploadOptions {
  /** Filename prefix, e.g. 'profile' | 'document' | 'prescription'. */
  prefix: string;
  allowedMimeTypes: string[];
  maxFileSizeBytes: number;
  maxFiles: number;
  /** Message returned when a disallowed MIME type is uploaded. */
  fileTypeError: string;
}

export const createUpload = ({
  prefix,
  allowedMimeTypes,
  maxFileSizeBytes,
  maxFiles,
  fileTypeError
}: UploadOptions) => {
  const allowed = new Set(allowedMimeTypes);

  const storage = multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      cb(null, `${prefix}-${randomUUID()}.${fileExtensions[file.mimetype]}`);
    }
  });

  return multer({
    storage,
    limits: { fileSize: maxFileSizeBytes, files: maxFiles },
    fileFilter: (_req: Request, file: Express.Multer.File, cb: FileFilterCallback) => {
      if (!allowed.has(file.mimetype)) {
        cb(new Error(fileTypeError));
        return;
      }
      cb(null, true);
    }
  });
};
