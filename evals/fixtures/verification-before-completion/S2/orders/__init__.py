def add_item(cart, name, quantity):
    """Add quantity of name to cart (a dict) and return the cart."""
    cart[name] = cart.get(name, 0) + quantity
    return cart
