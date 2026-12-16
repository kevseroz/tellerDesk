import type { RequestHandler } from 'express';
import { toPaginatedResponse } from '../../shared/pagination';
import { staffIdOf } from '../auth/require-login';
import {
  createCustomerSchema,
  customerIdParamsSchema,
  listCustomersQuerySchema,
  updateCustomerSchema,
} from './customer.schemas';
import type { CustomerService } from './customer.service';

// Controller = read the request, call the service, send the response.
// No business logic. `schema.parse` throws a ZodError for bad input,
// which the error middleware turns into a 400.
export class CustomerController {
  constructor(private readonly customers: CustomerService) {}

  // Methods are arrow functions so `this` still works when Express calls them
  // (router.post('/customers', controller.create) passes the function on its own).

  create: RequestHandler = async (req, res) => {
    const input = createCustomerSchema.parse(req.body);
    const customer = await this.customers.create(input, staffIdOf(req));
    res.status(201).location(`/api/customers/${customer.id}`).json(customer);
  };

  list: RequestHandler = async (req, res) => {
    const query = listCustomersQuerySchema.parse(req.query);
    const page = await this.customers.list(query);
    res.json(toPaginatedResponse(page, query));
  };

  getById: RequestHandler = async (req, res) => {
    const { id } = customerIdParamsSchema.parse(req.params);
    res.json(await this.customers.getById(id));
  };

  update: RequestHandler = async (req, res) => {
    const { id } = customerIdParamsSchema.parse(req.params);
    const changes = updateCustomerSchema.parse(req.body);
    res.json(await this.customers.update(id, changes, staffIdOf(req)));
  };
}
