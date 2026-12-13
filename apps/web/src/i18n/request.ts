import { getRequestConfig } from 'next-intl/server';
import { LOCALE, messages } from './messages';

export default getRequestConfig(async () => ({
  locale: LOCALE,
  messages,
  timeZone: 'America/Argentina/Buenos_Aires',
}));
