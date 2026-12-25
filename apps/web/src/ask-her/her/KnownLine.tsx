import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import '../ask-her.css';

import { Icon } from '@/shell/Icon';

/** In « Ton équipe »: the way to what her team knows of her. */
export const KnownLine = (): JSX.Element => (
  <Link to="/aujourdhui/ce-que-ton-equipe-sait" className="ah-line">
    Ce que ton équipe sait de toi
    <Icon name="next" />
  </Link>
);
