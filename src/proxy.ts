/**
 * Exige login do cliente (nome + WhatsApp) antes de usar o site.
 * Liberados: /entrar, /admin (tem login próprio) e arquivos estáticos.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_CLIENTE, lerTokenCliente } from '@/lib/sessao-cliente';

export async function proxy(request: NextRequest) {
  const sessao = await lerTokenCliente(request.cookies.get(COOKIE_CLIENTE)?.value);
  if (sessao) return NextResponse.next();

  const url = request.nextUrl.clone();
  const volta = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  url.pathname = '/entrar';
  url.search = volta && volta !== '/' ? `?volta=${encodeURIComponent(volta)}` : '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!entrar|admin|_next/static|_next/image|images/|favicon.ico|robots.txt|sitemap.xml).*)'],
};
