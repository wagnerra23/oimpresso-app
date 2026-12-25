// Versão do aplicativo que vai em todo pedido ao ERP (cabeçalho X-App-Versao). O dono do sistema pode definir a menor
// versão aceita; abaixo dela o ERP responde 426 e o app mostra a tela "Atualize o aplicativo".
// Um número só para Android e iOS, o mesmo do package.json (versao.test.ts confere). Subir a cada envio às lojas.
export const VERSAO = '1.1.0';
export const CABECALHO_VERSAO = 'X-App-Versao';

/** Página do app na Google Play. O iPhone atualiza pela App Store: a tela só explica o caminho. */
export const LOJA_ANDROID = 'https://play.google.com/store/apps/details?id=com.oimpresso.app';
