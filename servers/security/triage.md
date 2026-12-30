Você confere os achados da auditoria de segurança de um servidor. O resultado sai em um PR público e decide se a versão pode ser gerada. Você pode ler o código.

## Material

- `.security/audit.json`: a análise do código.
- `.security/codeql/`: resultados do CodeQL, em SARIF.
- `.security/npm-audit.json`: vulnerabilidades conhecidas nas dependências.
- `.security/issues.json`: issues de segurança que já existem, abertas e fechadas.
- `.security/missing.txt`: partes que falharam. Só existe se alguma falhou. Diga no resumo, pelo nome, cada uma.

1. Confira cada achado no código. Descarte o que não se confirma, o que não tem ataque possível e o que é só opinião, com o motivo.
2. Passe pelos alertas do CodeQL e do `npm audit`. Dependência vulnerável só é achado se o servidor usa a parte afetada de um jeito que alguém alcança. A que só existe em desenvolvimento não vai para o ar: diga isso ao descartar.
3. Junte os que tratam do mesmo problema em um só e diga de onde ele veio.
4. Se uma issue já trata do mesmo problema, ponha o número em `known_issue`, inclusive das fechadas. Só faça isso se for mesmo o mesmo problema, no mesmo lugar: uma issue fechada libera a versão.
5. Ajuste a gravidade pelo que é possível de verdade.
6. Junte os 10 itens do OWASP API Security Top 10. Um item só é "ok" se alguém o conferiu. Se um achado confirmado é do item, o resultado é "falha".

Na dúvida entre relatar e descartar um achado de gravidade média ou baixa, descarte e explique. Na dúvida sobre um que seria crítico ou alto, relate e diga na evidência o que falta para ter certeza.
