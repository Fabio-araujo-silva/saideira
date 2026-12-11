/**
 * Emoji do item, mostrado à esquerda do nome na hora de dividir a conta.
 * Quem escolhe é a IA ao ler a comanda; este mapa por palavra-chave é a
 * reserva para itens digitados à mão e para o que a IA não devolver.
 */

/** Ordem importa: o primeiro que bater ganha ("suco de laranja" vira 🧃 e não 🍊). */
const REGRAS: [RegExp, string][] = [
  [/\b(agua|h2o|crystal|bonafont)\b/, '💧'],
  [/\b(chopp?|chope|cerv|cerveja|breja|brahma|skol|heineken|original|amstel|budweiser|stella|corona|spaten|eisenbahn|itaipava|antarctica|pilsen|ipa|lager|long ?neck|ln|litrao|garrafa)\b/, '🍺'],
  [/\b(caipi\w*|batida|drink|drinque|gin|tonica|mojito|aperol|spritz|negroni|margarita|cosmopolitan|sex on the beach)\b/, '🍹'],
  [/\b(vinho|tinto|branco seco|rose|espumante|sangria|prosecco|champanhe)\b/, '🍷'],
  [/\b(dose|pinga|cachaca|whisky|whiskey|vodka|tequila|rum|conhaque|steinhaeger|campari|jagermeister|jager|shot|licor|cynar|fernet)\b/, '🥃'],
  [/\b(suco|juice|limonada|laranjada)\b/, '🧃'],
  [/\b(refri|refrigerante|coca|guarana|fanta|sprite|pepsi|soda|kuat|schweppes|tubaina|energetico|red ?bull|monster)\b/, '🥤'],
  [/\b(cafe|expresso|espresso|cappuccino|capuccino|pingado)\b/, '☕'],
  [/\b(cha|mate|chimarrao)\b/, '🍵'],
  [/\b(fritas?|batata)\b/, '🍟'],
  [/\b(pizza|calzone|esfiha|esfirra)\b/, '🍕'],
  [/\b(hamburguer|hamburger|burger|x-?(salada|tudo|burguer|bacon|egg|frango|calabresa)|xis|lanche|sanduiche|beirute|bauru)\b/, '🍔'],
  [/\b(hot ?dog|cachorro.quente|dogao)\b/, '🌭'],
  [/\b(pastel|pasteis)\b/, '🥟'],
  [/\b(coxinha|bolinho|kibe|quibe|croquete|risole|salgado|empada|empadinha|enroladinho)\b/, '🧆'],
  [/\b(tilapia|peixe|isca de peixe|salmao|bacalhau|pescada|merluza|sardinha|manjuba)\b/, '🐟'],
  [/\b(camarao|camaroes|lula|polvo|frutos do mar|marisco|mexilhao)\b/, '🦐'],
  [/\b(frango|galinha|passarinho|asa|asinha|coxa|sobrecoxa|tulipa|drumet)\b/, '🍗'],
  [/\b(espeto|espetinho|churrasco|picanha|alcatra|maminha|contra.?file|file|carne|costela|cupim|fraldinha|bife|bisteca|lombo|kafta)\b/, '🥩'],
  [/\b(torresmo|bacon|pururuca|panceta|linguica|calabresa|salsicha|salame|copa|mortadela)\b/, '🥓'],
  [/\b(queijo|provolone|mussarela|muçarela|coalho|parmesao|gorgonzola|tabua de frios|frios)\b/, '🧀'],
  [/\b(amendoim|castanha|pistache|petisco|tira.?gosto|azeitona)\b/, '🥜'],
  [/\b(mandioca|aipim|macaxeira|polenta)\b/, '🍠'],
  [/\b(salada|alface|legume|vinagrete|caprese)\b/, '🥗'],
  [/\b(arroz|feijao|feijoada|prato feito|pf|executivo|marmita|parmegiana|strogonoff|estrogonofe)\b/, '🍛'],
  [/\b(macarrao|espaguete|lasanha|nhoque|massa|penne|talharim)\b/, '🍝'],
  [/\b(sushi|sashimi|temaki|hot roll|uramaki|niguiri|joe)\b/, '🍣'],
  [/\b(caldo|sopa|canja)\b/, '🍲'],
  [/\b(pao|baguete|bruschetta|torrada)\b/, '🥖'],
  [/\b(sorvete|picole|acai|milk.?shake|sundae)\b/, '🍨'],
  [/\b(pudim|brigadeiro|bolo|torta|petit gateau|mousse|doce|sobremesa|brownie|chocolate|cocada|pacoca)\b/, '🍰'],
  [/\b(gelo)\b/, '🧊'],
  [/\b(cigarro|palheiro|isqueiro|narguile|essencia|rosh)\b/, '🚬'],
];

/** Tira acento e caixa para o mapa achar "Cachaça", "CACHACA" e "cachaça". */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** Emoji pelo nome do item; sempre devolve um (genérico quando não reconhece). */
export function emojiDoItem(descricao: string, tipo: 'consumo' | 'couvert' | 'desconto' | 'taxa' = 'consumo'): string {
  if (tipo === 'couvert') return '🎵';
  if (tipo === 'taxa') return '🛵';
  if (tipo === 'desconto') return '🏷️';
  const texto = normalizar(descricao);
  if (/\b(couvert|musica|banda)\b/.test(texto)) return '🎵';
  for (const [padrao, emoji] of REGRAS) if (padrao.test(texto)) return emoji;
  return '🍽️';
}

/**
 * Aceita só um emoji de verdade (um único grafema pictográfico), do jeito
 * que veio da IA. Qualquer outra coisa (texto, vários emojis, vazio) → null.
 */
export function emojiValido(valor: string | null | undefined): string | null {
  const limpo = valor?.trim();
  if (!limpo || limpo.length > 16) return null;
  const grafemas = [...new Intl.Segmenter('pt-BR', { granularity: 'grapheme' }).segment(limpo)];
  if (grafemas.length !== 1) return null;
  return /\p{Extended_Pictographic}/u.test(limpo) ? limpo : null;
}
