const cds = require('@sap/cds');
const { principal } = require('./practice-session.cjs');

module.exports = (request, _response, next) => {
  cds.context.user = principal(request) ?? new cds.User({
    id: 'portfolio-auditor', roles: ['Auditor'], attr: { organization: 'ASTER' },
  });
  next();
};
