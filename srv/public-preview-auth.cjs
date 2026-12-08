const cds = require('@sap/cds');

module.exports = (_request, _response, next) => {
  cds.context.user = new cds.User({
    id: 'portfolio-auditor', roles: ['Auditor'], attr: { organization: 'ASTER' },
  });
  next();
};
