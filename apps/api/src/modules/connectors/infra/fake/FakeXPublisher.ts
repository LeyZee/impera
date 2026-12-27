import {
  XApiError,
  type UploadState,
  type XFailure,
  type XFile,
  type XPublisherPort,
} from '../../domain/x-publishing';

type Method = keyof XPublisherPort;

/** X in memory (ADR 0177 § 1): files handed over, posts made public, its refusals and its lost answers on demand. */
export class FakeXPublisher implements XPublisherPort {
  /** The state a file starts in: a video takes X a while. */
  startsAs: UploadState = 'ready';
  readonly calls: Method[] = [];
  /** What is public, in order. */
  readonly posted: { readonly ref: string; readonly text: string; readonly uploads: readonly string[] }[] =
    [];
  private readonly uploads = new Map<string, UploadState>();
  private readonly refusals = new Map<Method, XFailure>();
  private answerLost = false;

  refuse(method: Method, kind: XFailure): this {
    this.refusals.set(method, kind);
    return this;
  }

  restore(): this {
    this.refusals.clear();
    this.answerLost = false;
    return this;
  }

  /** The next posts go public, and their answer never comes back. */
  loseTheAnswer(): this {
    this.answerLost = true;
    return this;
  }

  setState(upload: string, state: UploadState): this {
    this.uploads.set(upload, state);
    return this;
  }

  async upload(file: XFile): Promise<string> {
    let bytes = 0;
    for await (const piece of file.read()) bytes += piece.length;
    return this.run('upload', () => {
      if (bytes !== file.bytes) throw new XApiError('file_refused');
      const upload = `fake-upload-${String(this.uploads.size + 1)}`;
      this.uploads.set(upload, this.startsAs);
      return upload;
    });
  }

  uploadState(upload: string): Promise<UploadState> {
    return this.run('uploadState', () => this.uploads.get(upload) ?? 'failed');
  }

  post(text: string, uploads: readonly string[]): Promise<string> {
    return this.run('post', () => {
      const ref = `fake-post-${String(this.posted.length + 1)}`;
      this.posted.push({ ref, text, uploads });
      if (this.answerLost) throw new XApiError('unavailable');
      return ref;
    });
  }

  findPost(text: string): Promise<string | null> {
    return this.run('findPost', () => this.posted.find((post) => post.text === text)?.ref ?? null);
  }

  private run<T>(method: Method, act: () => T): Promise<T> {
    this.calls.push(method);
    try {
      const refusal = this.refusals.get(method);
      if (refusal !== undefined) throw new XApiError(refusal);
      return Promise.resolve(act());
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
