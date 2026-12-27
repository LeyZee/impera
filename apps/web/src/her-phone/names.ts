import type { DropCategory } from '@impera/contracts';

/** A content's name on her phone: one or two words, as she says it (maquette du 24/12). */
export const PHONE_NAMES: Readonly<Record<DropCategory, string>> = {
  feed_shoot: 'Séance',
  feed_video: 'Vidéo courte',
  script: 'Script',
  mass_dm: 'Relance',
  reveal_story: 'Story',
  instagram_story: 'Story Insta',
  instagram_reel: 'Reel',
  instagram_post: 'Photo Insta',
  telegram_post: 'Telegram',
  whale_gift: 'Cadeau',
  voice_beep: 'Vocal du bip',
  voice_real: 'Vocal «\u00a0bien réelle\u00a0»',
  sale_video: 'À vendre',
  custom_order: 'Commande',
};
