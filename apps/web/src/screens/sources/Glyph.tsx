import type { JSX } from 'react';

import type { Net } from './words';

import { Icon } from '@/shell/Icon';
import { NetGlyph } from '@/shell/NetLogo';

/** A network's glyph in the words' ink; a link's where the network is none of those Impera knows. */
export function Glyph({ net }: { net: Net | null }): JSX.Element {
  return net === null || net === 'other' || net === 'reddit' ? <Icon name="link" /> : <NetGlyph net={net} />;
}
