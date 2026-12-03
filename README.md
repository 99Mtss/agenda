# BarberAgenda

Site responsivo de agendamento e painel administrativo, integrado ao Firebase Realtime Database.

## Configurações da agenda

Funcionários e serviços são gerenciados na seção **Configurações** do painel. Os dados ficam no Firebase Realtime Database em `siteSettings/catalog/professionals` e `siteSettings/catalog/services`; o site não fornece itens de demonstração nem preenche o banco com valores padrão. Registros que já estejam salvos no Firebase não são removidos automaticamente; desative no painel os itens antigos que não devem mais aparecer, preservando as reservas que os referenciam. Os IDs dos profissionais não devem ser reutilizados, pois identificam suas agendas.

Serviços têm nome, descrição, preço e duração. A duração deve ser múltipla de 30 minutos; todos os blocos correspondentes ficam ocupados durante a reserva e são liberados ao cancelar.

Na seção **Bloqueios da agenda** das Configurações, o proprietário pode fechar uma data inteira ou bloquear uma faixa de horários em intervalos de 30 minutos. Esses bloqueios ficam em `siteSettings/availabilityBlocks`; agendamentos que já existiam são mantidos e sinalizados no painel. Ao publicar novas regras do Firebase, mantenha a validação de bloqueios de data e horário presente em `database.rules.json`.

A logo é carregada de `assets/agenda-barber-logo.png`, definida pela constante `BUSINESS_LOGO_PATH` em `js/booking.js`. Ela aparece no cabeçalho, no destaque circular e no rodapé do site público. Para trocá-la, substitua o arquivo nessa pasta ou atualize o caminho na constante.

As regras preparadas para o Realtime Database estão em `database.rules.json`. Elas mantêm os dados pessoais dos agendamentos privados, permitem leitura pública das configurações e dos horários ocupados, e restringem alterações administrativas ao UID do proprietário configurado no painel.

O fluxo público usa autenticação anônima para reservar e liberar apenas os próprios bloqueios de horário. Habilite o provedor **Anônimo** em Firebase Authentication > Sign-in method. As regras comparam os dados do funcionário e serviço com o catálogo, mas não conseguem verificar completamente a sequência contígua de todos os slots enviados pelo navegador. Um backend confiável (por exemplo, uma Cloud Function) é necessário para garantir essa validação e proteger contra abuso automatizado de contas anônimas. A logo não usa Firebase Storage.

No mobile, o agendamento é apresentado em telas separadas; no desktop, o fluxo em etapas permanece no painel lateral. A identidade visual usa grafite, creme e cobre, definidos pelas variáveis no início de `css/style.css`.

