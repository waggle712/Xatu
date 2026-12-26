import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  type EmployeeCard,
  type FileRef,
  type fileInputSchema,
  MAX_PEOPLE_FILE_BYTES,
  sniffImageType,
} from '@xatu/shared';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { MEDIA_STORAGE, type MediaStorage } from '../media/storage.js';
import { card, type CardRow, missing, type Tx } from './shared.js';

const LINK_SECONDS = 600;
/** Belongs to nothing yet. */
const UNUSED = { taskId: null, leaveId: null, bugId: null, photoOf: null, cost: null };
const refused = (message: string) => new AppError('bad_file', message, HttpStatus.BAD_REQUEST);

/** Private files of the team. Read only through a short-lived link, after an access check. */
@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
  ) {}

  async upload(userId: string, input: z.output<typeof fileInputSchema>): Promise<FileRef> {
    let body = Buffer.from(input.data, 'base64');
    if (body.length === 0 || body.length > MAX_PEOPLE_FILE_BYTES)
      throw refused('The file can be at most 5 MB.');
    // What the file is, from its bytes and not from its name.
    const real =
      body.subarray(0, 5).toString('latin1') === '%PDF-' ? 'application/pdf' : sniffImageType(body);
    if (real !== input.type) throw refused('This is not a PDF, JPG, PNG or WebP file.');
    let type: string = real;
    if (real !== 'application/pdf') {
      try {
        // Turned the right way up, and without the place and device a photo carries.
        const image = sharp(body, { limitInputPixels: 40_000_000 })
          .rotate()
          .resize(2400, 2400, { fit: 'inside', withoutEnlargement: true });
        body = await (real === 'image/png' ? image.png() : image.jpeg({ quality: 85 })).toBuffer();
        type = real === 'image/png' ? 'image/png' : 'image/jpeg';
      } catch {
        throw refused('This picture could not be read. Try another one.');
      }
    }
    const key = `private/people/${randomUUID()}.${type.split('/')[1]}`;
    await this.storage.write(key, body, type);
    const f = await this.prisma.peopleFile.create({
      data: { key, name: input.name, contentType: type, bytes: body.length, uploadedById: userId },
    });
    return { id: f.id, name: f.name, bytes: f.bytes };
  }

  /** The person's own unused uploads, or a 404: nobody can attach a file they did not upload. */
  async takeTx(tx: Tx, userId: string, ids: string[], images = false): Promise<void> {
    if (ids.length === 0) return;
    const found = await tx.peopleFile.count({
      where: {
        id: { in: ids },
        uploadedById: userId,
        ...UNUSED,
        ...(images ? { contentType: { startsWith: 'image/' } } : {}),
      },
    });
    if (found !== new Set(ids).size) throw missing('file');
  }

  async find(id: string) {
    const f = await this.prisma.peopleFile.findUnique({
      where: { id },
      include: { photoOf: { select: { id: true } }, cost: { select: { id: true } } },
    });
    if (!f) throw missing('file');
    return f;
  }

  url(key: string): Promise<string> {
    return this.storage.createReadUrl(key, LINK_SECONDS);
  }

  /** Cards with a link to each photo. */
  cards(rows: CardRow[]): Promise<EmployeeCard[]> {
    return Promise.all(
      rows.map(async (r) => card(r, r.photoFile ? await this.url(r.photoFile.key) : null)),
    );
  }

  /** Uploads nobody used within a day. */
  async sweep(now = new Date()): Promise<number> {
    const old = await this.prisma.peopleFile.findMany({
      where: {
        createdAt: { lt: new Date(now.getTime() - 86_400_000) },
        ...UNUSED,
      },
      take: 200,
    });
    for (const f of old) {
      await this.storage.delete(f.key);
      await this.prisma.peopleFile.deleteMany({
        where: { id: f.id, ...UNUSED },
      });
    }
    return old.length;
  }
}
