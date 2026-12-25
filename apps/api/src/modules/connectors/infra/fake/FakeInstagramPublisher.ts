import { InstagramMediaRefSchema, type InstagramMediaRef } from '@impera/contracts';

import { InstagramApiError, type InstagramFailure } from '../../domain/instagram-account';
import type { ContainerState, InstagramPublisherPort } from '../../domain/instagram-publishing';

type Method = keyof InstagramPublisherPort;

/**
 * Instagram's publishing in memory (PUB-02): drafts, their state, what went public, and Meta's refusals on demand,
 * the lost answer included. Like the port, it deletes, comments and sends nothing.
 */
export class FakeInstagramPublisher implements InstagramPublisherPort {
  left = 50;
  /** The state a new draft starts in: a video takes Meta a while. */
  startsAs: ContainerState = 'ready';
  readonly calls: Method[] = [];
  /** What is public, in order. */
  readonly published: string[] = [];
  private readonly containers = new Map<string, ContainerState>();
  private readonly refusals = new Map<Method, InstagramFailure>();
  private answerLost = false;

  refuse(method: Method, kind: InstagramFailure): this {
    this.refusals.set(method, kind);
    return this;
  }

  restore(): this {
    this.refusals.clear();
    this.answerLost = false;
    return this;
  }

  /** The next publications go public, and their answer never comes back. */
  loseTheAnswer(): this {
    this.answerLost = true;
    return this;
  }

  setState(container: string, state: ContainerState): this {
    this.containers.set(container, state);
    return this;
  }

  publicationsLeft(): Promise<number> {
    return this.run('publicationsLeft', () => this.left);
  }

  prepare(): Promise<string> {
    return this.run('prepare', () => this.draft());
  }

  prepareCarouselFile(): Promise<string> {
    return this.run('prepareCarouselFile', () => this.draft());
  }

  prepareCarousel(files: readonly string[]): Promise<string> {
    return this.run('prepareCarousel', () => {
      if (files.some((file) => this.containers.get(file) !== 'ready')) throw new InstagramApiError('refused');
      return this.draft();
    });
  }

  containerState(container: string): Promise<ContainerState> {
    return this.run('containerState', () => this.containers.get(container) ?? 'failed');
  }

  publish(container: string): Promise<InstagramMediaRef> {
    return this.run('publish', () => {
      if (this.containers.get(container) !== 'ready') throw new InstagramApiError('refused');
      this.containers.set(container, 'published');
      this.published.push(container);
      if (this.answerLost) throw new InstagramApiError('unavailable');
      return InstagramMediaRefSchema.parse(`fake-media-${String(this.published.length)}`);
    });
  }

  private draft(): string {
    const container = `fake-container-${String(this.containers.size + 1)}`;
    this.containers.set(container, this.startsAs);
    return container;
  }

  private run<T>(method: Method, act: () => T): Promise<T> {
    this.calls.push(method);
    try {
      const refusal = this.refusals.get(method);
      if (refusal !== undefined) throw new InstagramApiError(refusal);
      return Promise.resolve(act());
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }
}
