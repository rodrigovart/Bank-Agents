## Neste projeto

A Bank-API guarda contas, cartões, lançamentos e escolhas, e lê os bancos pela Pluggy. Publicada, só o Bank-BFF a alcança: a hospedagem confere a identidade dele, e a `SERVICE_KEY` continua valendo. O que mais vale atacar: a chave do serviço, as chaves e os `itemId` da Pluggy, o banco de dados e o backup. As chaves da Pluggy só podem existir na tarefa que sincroniza.
