/** Link de WhatsApp con el texto ya escrito (el usuario elige el contacto). */
export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Fecha corta en castellano: "20/12". */
export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' });
}
