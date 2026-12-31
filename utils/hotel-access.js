function hotelScope(user, writable = false) {
  if (!user || user.accountStatus === "suspended") {
    throw new Error("Unauthorized management access");
  }

  if (user.role === "super_admin") {
    return writable
      ? { approvalStatus: { $ne: "archived" } }
      : {};
  }

  if (user.role === "hotel_owner") {
    const scope = { owner: user._id };

    if (writable) {
      scope.approvalStatus = {
        $nin: ["suspended", "archived"]
      };
    }

    return scope;
  }

  throw new Error("Unauthorized management role");
}

module.exports = { hotelScope };
