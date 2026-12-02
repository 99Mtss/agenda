# BarberAgenda

Site responsivo de agendamento e painel administrativo, integrado ao Firebase Realtime Database.

## Configurações da agenda

Funcionários e serviços são gerenciados na seção **Configurações** do painel. Os dados ficam no Firebase Realtime Database em `siteSettings/catalog/professionals` e `siteSettings/catalog/services`. Itens desativados deixam de aparecer para clientes, mas permanecem armazenados para preservar reservas antigas. Os IDs dos profissionais não devem ser reutilizados, pois identificam suas agendas.

Serviços têm nome, descrição, preço e duração. A duração deve ser múltipla de 30 minutos; todos os blocos correspondentes ficam ocupados durante a reserva e são liberados ao cancelar.

A logo pode ser enviada do celular ou computador em PNG, JPG ou WebP, com até 5 MB. O arquivo fica no Firebase Storage em `business-logos/` e sua URL em `siteSettings/branding`. Ela aparece no cabeçalho, no destaque circular e no rodapé do site público.

Para esses recursos funcionarem, as regras do Realtime Database precisam permitir leitura pública de `siteSettings` e escrita somente pelo proprietário autenticado. As regras do Firebase Storage também devem permitir que o proprietário envie e remova arquivos no caminho `business-logos/`. Este repositório não contém arquivos de regras do Firebase; confira as regras do projeto no Console antes de publicar.

No mobile, o agendamento é apresentado em telas separadas; no desktop, o fluxo em etapas permanece no painel lateral. A identidade visual usa grafite, creme e cobre, definidos pelas variáveis no início de `css/style.css`.

