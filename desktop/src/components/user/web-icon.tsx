import { Globe, Instagram, LinkIcon, Twitter, Youtube } from '../../lib/icons';

export function getWebIcon(service: string) {
  switch (service.toLowerCase()) {
    case 'instagram':
      return <Instagram size={18} />;
    case 'twitter':
      return <Twitter size={18} />;
    case 'youtube':
      return <Youtube size={18} />;
    case 'personal':
      return <Globe size={18} />;
    default:
      return <LinkIcon size={18} />;
  }
}
