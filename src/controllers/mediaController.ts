import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { metaGraphApi } from '../services/metaGraphApi';
import { ValidationError } from '../utils/errors';
import { getOptionalQueryString, getParam, numericIdSchema } from '../utils/validation';

const SUPPORTED_MEDIA_MIME_TYPES = new Set([
  'audio/aac',
  'audio/mp4',
  'audio/mpeg',
  'audio/amr',
  'audio/ogg',
  'audio/opus',
  'application/vnd.ms-powerpoint',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/pdf',
  'text/plain',
  'application/vnd.ms-excel',
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/3gp',
  'video/3gpp',
]);

const uploadMediaSchema = z.object({
  phoneNumberId: numericIdSchema.optional(),
  mimeType: z
    .string()
    .trim()
    .refine((val) => SUPPORTED_MEDIA_MIME_TYPES.has(val.split(';')[0]!.trim().toLowerCase()), {
      message: 'Unsupported WhatsApp Cloud API media MIME type',
    }),
  fileName: z.string().trim().min(1).max(255).optional(),
  fileBase64: z.string().trim().min(1),
});

export async function uploadMedia(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = uploadMediaSchema.parse(req.body);
    const cleaned = parsed.fileBase64.replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleaned, 'base64');

    if (buffer.length === 0) {
      throw new ValidationError('Decoded media file buffer is empty');
    }

    const ext = parsed.mimeType.split('/')[1]?.split(';')[0] ?? 'bin';
    const fileName = parsed.fileName ?? `upload.${ext}`;

    const result = await metaGraphApi.uploadMedia(
      buffer,
      parsed.mimeType,
      fileName,
      parsed.phoneNumberId
    );

    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function retrieveMediaUrl(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const mediaId = numericIdSchema.parse(getParam(req, 'mediaId'));
    const phoneNumberId = getOptionalQueryString(req, 'phoneNumberId');
    if (phoneNumberId) numericIdSchema.parse(phoneNumberId);

    const metadata = await metaGraphApi.retrieveMediaUrl(mediaId, phoneNumberId);
    res.status(200).json({
      success: true,
      data: metadata,
    });
  } catch (error) {
    next(error);
  }
}

export async function downloadMedia(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const mediaId = numericIdSchema.parse(getParam(req, 'mediaId'));
    const phoneNumberId = getOptionalQueryString(req, 'phoneNumberId');
    if (phoneNumberId) numericIdSchema.parse(phoneNumberId);

    const downloaded = await metaGraphApi.downloadMedia(mediaId, phoneNumberId);

    res.setHeader('Content-Type', downloaded.contentType);
    if (downloaded.contentLength !== undefined) {
      res.setHeader('Content-Length', String(downloaded.contentLength));
    }
    if (downloaded.metadata.sha256) {
      res.setHeader('X-Media-Sha256', downloaded.metadata.sha256);
    }
    res.status(200).send(downloaded.buffer);
  } catch (error) {
    next(error);
  }
}

export async function deleteMedia(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const mediaId = numericIdSchema.parse(getParam(req, 'mediaId'));
    const phoneNumberId = getOptionalQueryString(req, 'phoneNumberId');
    if (phoneNumberId) numericIdSchema.parse(phoneNumberId);

    const result = await metaGraphApi.deleteMedia(mediaId, phoneNumberId);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
