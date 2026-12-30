const destinations = {
  super_admin: "/admin",
  approval_admin: "/approval",
  hotel_owner: "/management",
  customer: "/stays"
};

function dashboardFor(user) {
  return destinations[user.role] || null;
}

function regenerate(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(err => {
      if (err) return reject(err);
      resolve();
    });
  });
}

function completeLogin(req, user) {
  return new Promise((resolve, reject) => {
    req.login(user, err => {
      if (err) return reject(err);

      req.session.authVersion =
        user.authVersion || 0;

      resolve();
    });
  });
}

module.exports = {
  dashboardFor,
  regenerate,
  completeLogin
};
